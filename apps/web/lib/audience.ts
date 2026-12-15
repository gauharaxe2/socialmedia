import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import type { PostCard } from "@snapglint/shared";
import { firebaseAuth, firebaseDb } from "./firebase";
import { loadCloudPosts } from "./upload-cloud";

const storageKey = "snapglint.following";

export function readLocalFollowing() {
  try {
    const raw = localStorage.getItem(storageKey);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeLocalFollowing(handles: string[]) {
  localStorage.setItem(storageKey, JSON.stringify([...new Set(handles)]));
}

export async function rememberFollow(handle: string, following: boolean) {
  const next = new Set(readLocalFollowing());
  if (following) next.add(handle);
  else next.delete(handle);
  writeLocalFollowing([...next]);
  const auth = firebaseAuth();
  await auth.authStateReady();
  if (!auth.currentUser) return;
  const id = `${auth.currentUser.uid}_${handle}`;
  try {
    if (following) await setDoc(doc(firebaseDb(), "follows", id), { followerId: auth.currentUser.uid, handle });
    else await deleteDoc(doc(firebaseDb(), "follows", id));
  } catch {
    return;
  }
}

export async function followedHandles() {
  const local = readLocalFollowing();
  try {
    const auth = firebaseAuth();
    await auth.authStateReady();
    if (!auth.currentUser) return local;
    const snap = await getDocs(query(collection(firebaseDb(), "follows"), where("followerId", "==", auth.currentUser.uid)));
    const remote = snap.docs.map((item) => String(item.data().handle || "")).filter(Boolean);
    return [...new Set([...local, ...remote])];
  } catch {
    return local;
  }
}

export async function audiencePosts(viewerHandle: string | null) {
  const posts = await loadCloudPosts().catch(() => [] as PostCard[]);
  const following = new Set(viewerHandle ? await followedHandles() : []);
  if (viewerHandle) following.add(viewerHandle);
  const counts = new Map<string, number>();
  for (const post of posts) {
    const handle = post.author.handle;
    if (!handle || following.has(handle)) continue;
    counts.set(handle, (counts.get(handle) || 0) + 1);
  }
  const suggested = new Set(
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([handle]) => handle),
  );
  return {
    followingPosts: posts.filter((post) => following.has(post.author.handle)),
    suggestedPosts: posts.filter((post) => suggested.has(post.author.handle)),
  };
}
