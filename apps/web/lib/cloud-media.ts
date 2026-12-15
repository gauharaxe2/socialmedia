import crypto from "node:crypto";
import type { PostCard } from "@snapglint/shared";
import { readGoogleAccount } from "./google-account";

const projectId = process.env.FIREBASE_PROJECT_ID || "snap-glint-axe";
const apiKey = "AIzaSyC_boYHki9htQPFsLMZ_DdAuI7cHmzrMUw";
const postsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/snapglint/documents/posts`;
const usersUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/snapglint/documents/users`;

type Fields = Record<string, { stringValue?: string }>;

function text(fields: Fields | undefined, key: string) {
  return fields?.[key]?.stringValue || "";
}

export async function imageDataUrl(idToken: string, file: File) {
  await readGoogleAccount(idToken);
  if (!file.type.startsWith("image/")) throw new Error("Upload a photo");
  if (file.size > 700_000) throw new Error("Photo must be under 700 KB after resizing");
  const bytes = Buffer.from(await file.arrayBuffer());
  return `data:${file.type};base64,${bytes.toString("base64")}`;
}

export async function saveAvatarUrl(idToken: string, avatarUrl: string) {
  const account = await readGoogleAccount(idToken);
  const response = await fetch(`${usersUrl}/${account.uid}?updateMask.fieldPaths=avatarUrl`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { avatarUrl: { stringValue: avatarUrl } } }),
  });
  if (!response.ok) throw new Error("Could not save your profile picture");
  return avatarUrl;
}

export async function saveCloudPost(idToken: string, input: { caption: string; imageUrl: string; handle: string; displayName: string; avatarUrl: string | null }) {
  const account = await readGoogleAccount(idToken);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const fields: Fields = {
    authorId: { stringValue: account.uid },
    handle: { stringValue: input.handle },
    displayName: { stringValue: input.displayName },
    avatarUrl: { stringValue: input.avatarUrl || "" },
    caption: { stringValue: input.caption.slice(0, 2200) },
    imageUrl: { stringValue: input.imageUrl },
    createdAt: { stringValue: createdAt },
  };
  const response = await fetch(`${postsUrl}?documentId=${id}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!response.ok) throw new Error("Could not publish that photo");
  return toPost(id, fields);
}

function toPost(id: string, fields: Fields): PostCard {
  return {
    id,
    kind: "photo",
    caption: text(fields, "caption"),
    language: "en",
    createdAt: text(fields, "createdAt") || new Date().toISOString(),
    likeCount: 0,
    commentCount: 0,
    saveCount: 0,
    viewCount: 0,
    reportCount: 0,
    liked: false,
    saved: false,
    author: {
      id: text(fields, "authorId"),
      handle: text(fields, "handle"),
      displayName: text(fields, "displayName") || "Snap Glint",
      avatarUrl: text(fields, "avatarUrl") || null,
      isPrivate: false,
    },
    media: [
      {
        id,
        kind: "image",
        url: text(fields, "imageUrl"),
        width: null,
        height: null,
        durationMs: null,
        position: 0,
      },
    ],
    hashtags: [],
  };
}

export async function listCloudPosts() {
  const response = await fetch(`${postsUrl}?pageSize=30&key=${apiKey}`);
  if (!response.ok) return [] as PostCard[];
  const body = (await response.json()) as { documents?: { name: string; fields?: Fields }[] };
  return (body.documents || [])
    .map((doc) => toPost(doc.name.split("/").pop() || crypto.randomUUID(), doc.fields || {}))
    .filter((post) => post.media[0]?.url)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
