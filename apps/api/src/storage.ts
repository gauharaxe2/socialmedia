import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

export type StoredObject = {
  key: string;
  externalUrl: string | null;
  contentType: string;
};

export interface ObjectStorage {
  readonly name: string;
  put(key: string, body: Buffer, contentType: string): Promise<StoredObject>;
  read(key: string): Promise<{ body: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

export function mimeFromName(filename: string, fallback = "application/octet-stream") {
  return MIME[path.extname(filename).toLowerCase()] || fallback;
}

export class LocalStorage implements ObjectStorage {
  readonly name = "local";

  constructor(private root: string) {}

  private resolve(key: string) {
    const full = path.resolve(this.root, key);
    const base = path.resolve(this.root);
    if (full !== base && !full.startsWith(base + path.sep)) {
      throw new Error("Invalid storage key");
    }
    return full;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body);
    await fs.writeFile(`${full}.ctype`, contentType);
    return { key, externalUrl: null, contentType };
  }

  async read(key: string) {
    try {
      const full = this.resolve(key);
      const body = await fs.readFile(full);
      let contentType = "application/octet-stream";
      try {
        contentType = (await fs.readFile(`${full}.ctype`, "utf8")).trim();
      } catch {
        contentType = mimeFromName(key);
      }
      return { body, contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    const full = this.resolve(key);
    await fs.rm(full, { force: true });
    await fs.rm(`${full}.ctype`, { force: true });
  }
}

export class S3Storage implements ObjectStorage {
  readonly name: string;
  private client: S3Client;

  constructor() {
    if (!config.s3.bucket || !config.s3.accessKeyId || !config.s3.secretAccessKey) {
      throw new Error("S3 storage selected but S3_BUCKET and credentials are missing");
    }
    this.name = config.s3.endpoint.includes("r2.cloudflarestorage.com") ? "r2" : "s3";
    this.client = new S3Client({
      region: config.s3.region,
      endpoint: config.s3.endpoint || undefined,
      forcePathStyle: config.s3.forcePathStyle,
      credentials: {
        accessKeyId: config.s3.accessKeyId,
        secretAccessKey: config.s3.secretAccessKey,
      },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
    const externalUrl = config.s3.publicBaseUrl ? `${config.s3.publicBaseUrl}/${key}` : null;
    return { key, externalUrl, contentType };
  }

  async read() {
    return null;
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: key }));
  }
}

export class BunnyStreamStorage implements ObjectStorage {
  readonly name = "bunny-stream";

  constructor() {
    if (!config.bunny.libraryId || !config.bunny.apiKey || !config.bunny.cdnHostname) {
      throw new Error("Bunny Stream selected but library id, API key, or CDN hostname is missing");
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const created = await fetch(`https://video.bunnycdn.com/library/${config.bunny.libraryId}/videos`, {
      method: "POST",
      headers: {
        AccessKey: config.bunny.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: key }),
    });
    if (!created.ok) throw new Error(`Bunny Stream create failed (${created.status})`);
    const payload = (await created.json()) as { guid?: string };
    if (!payload.guid) throw new Error("Bunny Stream did not return a video id");
    const uploaded = await fetch(
      `https://video.bunnycdn.com/library/${config.bunny.libraryId}/videos/${payload.guid}`,
      {
        method: "PUT",
        headers: { AccessKey: config.bunny.apiKey, "Content-Type": contentType },
        body: new Uint8Array(body),
      },
    );
    if (!uploaded.ok) throw new Error(`Bunny Stream upload failed (${uploaded.status})`);
    return {
      key: `bunny:${payload.guid}`,
      externalUrl: `https://${config.bunny.cdnHostname}/${payload.guid}/playlist.m3u8`,
      contentType,
    };
  }

  async read() {
    return null;
  }

  async delete(key: string) {
    const guid = key.replace(/^bunny:/, "");
    await fetch(`https://video.bunnycdn.com/library/${config.bunny.libraryId}/videos/${guid}`, {
      method: "DELETE",
      headers: { AccessKey: config.bunny.apiKey },
    });
  }
}

class RoutingStorage implements ObjectStorage {
  readonly name: string;

  constructor(
    private images: ObjectStorage,
    private videos: ObjectStorage | null,
  ) {
    this.name = videos ? `${images.name}+${videos.name}` : images.name;
  }

  put(key: string, body: Buffer, contentType: string) {
    if (contentType.startsWith("video/") && this.videos) return this.videos.put(key, body, contentType);
    return this.images.put(key, body, contentType);
  }

  read(key: string) {
    if (key.startsWith("bunny:")) return Promise.resolve(null);
    return this.images.read(key);
  }

  delete(key: string) {
    if (key.startsWith("bunny:") && this.videos) return this.videos.delete(key);
    return this.images.delete(key);
  }
}

export function createStorage(): ObjectStorage {
  const local = new LocalStorage(config.uploadDir);
  if (config.storageProvider === "local") return local;
  if (config.storageProvider === "s3" || config.storageProvider === "r2" || config.storageProvider === "minio") {
    return new S3Storage();
  }
  if (config.storageProvider === "bunny") {
    const images = config.s3.bucket ? new S3Storage() : local;
    return new RoutingStorage(images, new BunnyStreamStorage());
  }
  return local;
}

export const storage = createStorage();
