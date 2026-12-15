"use client";

import { useSession } from "@/components/providers";
import { useT } from "@/components/ui";
import { api } from "@/lib/api";
import { audiencePosts } from "@/lib/audience";
import { searchCloud } from "@/lib/search-cloud";
import type { PostCard, SearchResponse } from "@snapglint/shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function ExploreInner() {
  const { user } = useSession();
  const tr = useT();
  const params = useSearchParams();
  const initial = params.get("q") || "";
  const [query, setQuery] = useState(initial);
  const [posts, setPosts] = useState<PostCard[]>([]);
  const [search, setSearch] = useState<SearchResponse | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  async function runSearch(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      setSearch(null);
      return;
    }
    try {
      setSearch(await api.search(trimmed));
    } catch {
      setSearch(await searchCloud(trimmed));
    }
  }

  useEffect(() => {
    api
      .explore()
      .then((feed) => {
        setPosts(feed.items.flatMap((item) => (item.kind === "post" ? [item.post] : [])));
        setCursor(feed.nextCursor);
      })
      .catch(async () => {
        const audience = await audiencePosts(user?.handle ?? null);
        setPosts([...audience.followingPosts, ...audience.suggestedPosts]);
        setCursor(null);
      });
  }, [user?.handle]);

  useEffect(() => {
    if (!initial) return;
    setQuery(initial);
    runSearch(initial).catch(() => setSearch({ users: [], hashtags: [], posts: [] }));
  }, [initial]);

  return (
    <main className="mx-auto max-w-3xl px-3 py-4">
      <form
        className="sticky top-16 z-10 md:top-4"
        onSubmit={async (event) => {
          event.preventDefault();
          await runSearch(query);
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tr("searchPlaceholder")}
          className="w-full rounded-full border border-line bg-card px-4 py-3 outline-none"
        />
      </form>
      {search ? (
        <section className="mt-4 grid gap-4">
          {search.users.length ? (
            <div className="flex gap-2 overflow-x-auto">
              {search.users.map((person) => (
                <Link key={person.id} href={`/u/${person.handle}`} className="shrink-0 rounded-full border border-line px-3 py-2 text-sm">
                  {person.displayName}
                  <span className="ms-2 text-muted">@{person.handle}</span>
                </Link>
              ))}
            </div>
          ) : null}
          {search.hashtags.length ? (
            <div className="flex flex-wrap gap-2">
              {search.hashtags.map((tag) => (
                <button
                  key={tag.tag}
                  className="rounded-full bg-gold/15 px-3 py-1 text-sm text-gold"
                  onClick={async () => {
                    setQuery(`#${tag.tag}`);
                    await runSearch(`#${tag.tag}`);
                  }}
                >
                  #{tag.tag} · {tag.count}
                </button>
              ))}
            </div>
          ) : null}
          {search.users.length + search.posts.length + search.hashtags.length === 0 ? <p className="text-muted">{tr("noResults")}</p> : null}
        </section>
      ) : null}
      <div className="mt-4 grid grid-cols-3 gap-1">
        {(search?.posts ?? posts).map((post) => (
          <Link key={post.id} href={`/p/${post.id}`} className="relative aspect-square bg-navy">
            {post.media[0]?.kind === "video" ? (
              <video src={post.media[0].url} className="h-full w-full object-cover" muted />
            ) : post.media[0] ? (
              <img src={post.media[0].url} alt="" className="h-full w-full object-cover" />
            ) : null}
            {post.media.length > 1 ? <span className="absolute end-2 top-2 text-xs text-white">▣</span> : null}
          </Link>
        ))}
      </div>
      {!search && cursor ? (
        <button
          className="mt-4 w-full rounded-full border border-line py-2 text-sm"
          onClick={async () => {
            const feed = await api.explore(cursor);
            setPosts((current) => [...current, ...feed.items.flatMap((item) => (item.kind === "post" ? [item.post] : []))]);
            setCursor(feed.nextCursor);
          }}
        >
          {tr("loadMore")}
        </button>
      ) : null}
    </main>
  );
}

export default function ExplorePage() {
  return (
    <Suspense>
      <ExploreInner />
    </Suspense>
  );
}
