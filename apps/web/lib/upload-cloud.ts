import type { PostCard } from "@snapglint/shared";
import { prepareImage } from "./prepare-image";

function googleToken() {
  const token = sessionStorage.getItem("snapglint.google");
  if (!token) throw new Error("Sign in with Google again to add photos");
  return token;
}

export async function uploadAvatarCloud(file: File) {
  const body = new FormData();
  body.append("file", await prepareImage(file));
  const response = await fetch("/api/media/avatar", {
    method: "POST",
    headers: { "x-google-token": googleToken() },
    body,
  });
  const saved = (await response.json()) as { avatarUrl?: string; error?: { message?: string } };
  if (!response.ok || !saved.avatarUrl) throw new Error(saved.error?.message || "Could not save your profile picture");
  return saved.avatarUrl;
}

export async function publishPhotoCloud(
  file: File,
  caption: string,
  author: { handle: string; displayName: string; avatarUrl: string | null },
) {
  const body = new FormData();
  body.append("file", await prepareImage(file));
  body.append("caption", caption);
  body.append("handle", author.handle);
  body.append("displayName", author.displayName);
  body.append("avatarUrl", author.avatarUrl || "");
  const response = await fetch("/api/media/post", {
    method: "POST",
    headers: { "x-google-token": googleToken() },
    body,
  });
  const post = (await response.json()) as PostCard & { error?: { message?: string } };
  if (!response.ok || !post.id) throw new Error(post.error?.message || "Could not publish that photo");
  return post;
}

export async function loadCloudPosts() {
  const response = await fetch("/api/media/posts");
  if (!response.ok) return [] as PostCard[];
  const body = (await response.json()) as { posts?: PostCard[] };
  return body.posts || [];
}
