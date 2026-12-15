import type { PostCard } from "@snapglint/shared";
import { doc, getDoc, getDocs, collection, setDoc } from "firebase/firestore";
import { firebaseAuth, firebaseDb } from "./firebase";
import { prepareImage } from "./prepare-image";

function googleToken() {
  const token = sessionStorage.getItem("snapglint.google");
  if (!token) throw new Error("Sign in with Google again to add photos");
  return token;
}

async function signedInGoogleUser() {
  const auth = firebaseAuth();
  await auth.authStateReady();
  return auth.currentUser;
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that photo"));
    reader.readAsDataURL(file);
  });
}

function asPost(id: string, data: Record<string, unknown>): PostCard | null {
  const imageUrl = typeof data.imageUrl === "string" ? data.imageUrl : "";
  if (!imageUrl) return null;
  const avatarUrl = typeof data.avatarUrl === "string" && data.avatarUrl ? data.avatarUrl : null;
  return {
    id,
    kind: "photo",
    caption: typeof data.caption === "string" ? data.caption : "",
    language: "en",
    createdAt: typeof data.createdAt === "string" ? data.createdAt : new Date(0).toISOString(),
    likeCount: 0,
    commentCount: 0,
    saveCount: 0,
    viewCount: 0,
    reportCount: 0,
    liked: false,
    saved: false,
    author: {
      id: typeof data.authorId === "string" ? data.authorId : "",
      handle: typeof data.handle === "string" ? data.handle : "",
      displayName: typeof data.displayName === "string" && data.displayName ? data.displayName : "Snap Glint",
      avatarUrl,
      isPrivate: false,
    },
    media: [{ id, kind: "image", url: imageUrl, width: null, height: null, durationMs: null, position: 0 }],
    hashtags: [],
  };
}

let cloudPostsCache: { at: number; posts: Promise<PostCard[]> } | null = null;

export function loadCloudPosts() {
  if (cloudPostsCache && Date.now() - cloudPostsCache.at < 60_000) return cloudPostsCache.posts;
  const posts = getDocs(collection(firebaseDb(), "posts"))
    .then((snap) =>
      snap.docs
        .map((item) => asPost(item.id, item.data()))
        .filter((post): post is PostCard => Boolean(post))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    )
    .catch((error) => {
      cloudPostsCache = null;
      throw error;
    });
  cloudPostsCache = { at: Date.now(), posts };
  return posts;
}

export async function savePublicProfile(profile: { handle: string; displayName: string; avatarUrl: string | null; bio?: string }) {
  const account = await signedInGoogleUser();
  if (!account || !profile.handle || !profile.displayName) return;
  await setDoc(
    doc(firebaseDb(), "profiles", account.uid),
    {
      handle: profile.handle,
      displayName: profile.displayName.slice(0, 50),
      avatarUrl: profile.avatarUrl || "",
      bio: (profile.bio || "").slice(0, 160),
    },
    { merge: true },
  );
}

export async function loadOwnAvatar() {
  const account = await signedInGoogleUser();
  if (!account) return null;
  const snap = await getDoc(doc(firebaseDb(), "users", account.uid));
  const avatarUrl = snap.data()?.avatarUrl;
  return typeof avatarUrl === "string" && avatarUrl ? avatarUrl : null;
}

export async function uploadAvatarCloud(file: File) {
  const image = await prepareImage(file);
  const avatarUrl = await fileToDataUrl(image);
  const account = await signedInGoogleUser();
  if (account) {
    await setDoc(doc(firebaseDb(), "users", account.uid), { avatarUrl }, { merge: true });
    return avatarUrl;
  }
  const body = new FormData();
  body.append("file", image);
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
  const image = await prepareImage(file);
  const imageUrl = await fileToDataUrl(image);
  const account = await signedInGoogleUser();
  if (account) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const post = asPost(id, {
      authorId: account.uid,
      handle: author.handle,
      displayName: author.displayName,
      avatarUrl: author.avatarUrl || "",
      caption: caption.slice(0, 2200),
      imageUrl,
      createdAt,
    });
    if (!post) throw new Error("Could not publish that photo");
    await setDoc(doc(firebaseDb(), "posts", id), {
      authorId: account.uid,
      handle: author.handle,
      displayName: author.displayName,
      avatarUrl: author.avatarUrl || "",
      caption: caption.slice(0, 2200),
      imageUrl,
      createdAt,
    });
    await savePublicProfile(author).catch(() => undefined);
    return post;
  }
  const body = new FormData();
  body.append("file", image);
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
