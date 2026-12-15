import type { PostCard, PublicUser, SearchResponse, UserCard } from "@snapglint/shared";
import { extractHashtags, foldSearch } from "@snapglint/shared";
import { collection, getDocs } from "firebase/firestore";
import { firebaseDb } from "./firebase";
import { loadCloudPosts } from "./upload-cloud";

function includesTerm(value: string, term: string, folded: string) {
  const raw = value.toLowerCase();
  if (term && raw.includes(term.toLowerCase())) return true;
  return Boolean(folded) && foldSearch(value).includes(folded);
}

async function loadProfiles(): Promise<UserCard[]> {
  try {
    const snap = await getDocs(collection(firebaseDb(), "profiles"));
    return snap.docs.flatMap((item) => {
      const data = item.data();
      const handle = typeof data.handle === "string" ? data.handle : "";
      const displayName = typeof data.displayName === "string" ? data.displayName : "";
      if (!handle || !displayName) return [];
      const avatarUrl = typeof data.avatarUrl === "string" && data.avatarUrl ? data.avatarUrl : null;
      return [{ id: item.id, handle, displayName, avatarUrl, isPrivate: false }];
    });
  } catch {
    return [];
  }
}

export async function searchCloud(raw: string): Promise<SearchResponse> {
  const query = raw.trim();
  const tagQuery = query.startsWith("#");
  const term = query.replace(/^#/, "");
  const folded = foldSearch(term);
  const [posts, profiles] = await Promise.all([loadCloudPosts(), loadProfiles()]);
  const matchedPosts = posts.filter((post) => {
    const tags = extractHashtags(post.caption);
    if (tagQuery) return tags.some((tag) => includesTerm(tag, term, folded));
    return (
      includesTerm(post.caption, term, folded) ||
      includesTerm(post.author.handle, term, folded) ||
      includesTerm(post.author.displayName, term, folded) ||
      tags.some((tag) => includesTerm(tag, term, folded))
    );
  });
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of extractHashtags(post.caption)) {
      if (includesTerm(tag, term, folded)) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  const users = new Map<string, UserCard>();
  if (!tagQuery) {
    for (const person of profiles) {
      if (includesTerm(person.handle, term, folded) || includesTerm(person.displayName, term, folded)) users.set(person.handle, person);
    }
    for (const post of posts) {
      const person = post.author;
      if (!person.handle || users.has(person.handle)) continue;
      if (includesTerm(person.handle, term, folded) || includesTerm(person.displayName, term, folded)) users.set(person.handle, person);
    }
  }
  return {
    users: [...users.values()].slice(0, 20),
    hashtags: [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
      .slice(0, 20),
    posts: matchedPosts.slice(0, 24),
  };
}

export async function cloudProfile(handle: string): Promise<{ user: PublicUser; posts: PostCard[] } | null> {
  const [posts, profiles] = await Promise.all([loadCloudPosts().catch(() => []), loadProfiles()]);
  const mine = posts.filter((post) => post.author.handle === handle);
  const person = profiles.find((profile) => profile.handle === handle) || mine[0]?.author;
  if (!person) return null;
  return {
    user: {
      ...person,
      bio: "",
      language: "en",
      role: "user",
      counts: { posts: mine.length, followers: 0, following: 0 },
      viewer: null,
      postsHidden: false,
    },
    posts: mine,
  };
}
