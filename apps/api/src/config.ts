import fs from "node:fs";
import path from "node:path";
import { adsConfig, brand } from "@snapglint/shared";

function loadEnvFile(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env"));
loadEnvFile(path.resolve(process.cwd(), "../../.env"));

export const config = {
  databaseUrl: process.env.DATABASE_URL || "postgres://snapglint:snapglint@127.0.0.1:5432/snapglint",
  redisUrl: process.env.REDIS_URL || "",
  redisPrefix: process.env.REDIS_PREFIX || "snapglint",
  jwtSecret: process.env.JWT_SECRET || "dev-only-change-me-please",
  port: Number(process.env.API_PORT || 4000),
  webOrigin: process.env.WEB_ORIGIN || "http://localhost:3000",
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "http://127.0.0.1:4000").replace(/\/$/, ""),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads"),
  storageProvider: (process.env.STORAGE_PROVIDER || "local").toLowerCase(),
  brand,
  ads: adsConfig,
  s3: {
    endpoint: process.env.S3_ENDPOINT || "",
    region: process.env.S3_REGION || "auto",
    bucket: process.env.S3_BUCKET || "",
    accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || "").replace(/\/$/, ""),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  },
  oauthDev: process.env.OAUTH_DEV !== "false",
  bunny: {
    libraryId: process.env.BUNNY_STREAM_LIBRARY_ID || "",
    apiKey: process.env.BUNNY_STREAM_API_KEY || "",
    cdnHostname: (process.env.BUNNY_CDN_HOSTNAME || "").replace(/^https?:\/\//, "").replace(/\/$/, ""),
  },
};
