"use client";

import { PostCard } from "@/components/post-card";
import { useSession } from "@/components/providers";
import { SponsoredCard } from "@/components/sponsored";
import { StoryBar } from "@/components/stories";
import { useT } from "@/components/ui";
import { audiencePosts } from "@/lib/audience";
import { api } from "@/lib/api";
import type { AdsMeta, FeedItem, PostCard as Post } from "@snapglint/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export default function HomePage() {
  const { user, ready, lang } = useSession();
  const tr = useT();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [ads, setAds] = useState<AdsMeta | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (next?: string | null) => {
    try {
      const feed = await api.feed(next);
      setItems((current) =>
        next ? [...current, ...feed.items.filter((item) => item.kind === "post" || item.kind === "ad_slot")] : feed.items,
      );
      if (!next) setAds(feed.ads);
      setCursor(feed.nextCursor);
    } catch {
      if (!user) {
        setItems([]);
        setCursor(null);
        setLoading(false);
        return;
      }
      const audience = await audiencePosts(user.handle);
      setItems([
        ...audience.followingPosts.map((post) => ({ kind: "post" as const, post, source: "following" as const })),
        ...audience.suggestedPosts.map((post) => ({ kind: "post" as const, post, source: "suggested" as const })),
      ]);
      setAds(null);
      setCursor(null);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!ready || !user) return;
    load().catch(() => setLoading(false));
  }, [ready, user, load]);

  if (!ready) return <p className="p-8 text-muted">{tr("home")}</p>;
  if (!user) {
    return (
      <main className="mx-auto max-w-md p-8">
        <p>{tr("loginToContinue")}</p>
        <Link href="/login" className="mt-4 inline-block text-gold">
          {tr("logIn")}
        </Link>
      </main>
    );
  }

  const rings = items.find((item) => item.kind === "story_tray");
  const suggestions = items.find((item) => item.kind === "suggested_accounts");
  const posts = items.filter((item) => item.kind === "post");
  const stream = items.filter((item) => item.kind === "post" || item.kind === "ad_slot");
  const storyPlacement = ads?.placements.find((row) => row.surface === "stories");
  const storyAds =
    ads?.enabled && storyPlacement?.enabled && storyPlacement.placementId
      ? { everyN: storyPlacement.everyN, placementId: storyPlacement.placementId }
      : null;
  let suggestedHeading = false;

  return (
    <main className="mx-auto grid max-w-lg gap-4 px-3 py-4">
      <div className="space-y-2">
        <p className="text-xs tracking-[0.2em] text-gold">{tr("followingFeed")}</p>
        <p className="text-sm text-muted">{tr("newestFirst")}</p>
      </div>
      {rings && rings.kind === "story_tray" ? (
        <StoryBar
          rings={rings.users}
          storyAds={storyAds}
          viewerId={user.id}
          lang={lang}
          onPosted={() => {
            setLoading(true);
            load();
          }}
        />
      ) : null}
      {suggestions && suggestions.kind === "suggested_accounts" ? (
        <section className="rounded-3xl border border-line p-4">
          <h2 className="text-sm text-gold">{tr("suggested")}</h2>
          <div className="mt-3 grid gap-2">
            {suggestions.users.map((person) => (
              <Link key={person.id} href={`/u/${person.handle}`} className="flex items-center justify-between text-sm">
                <span>{person.displayName}</span>
                <span className="text-muted">@{person.handle}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      {loading ? <p className="text-muted">{tr("home")}</p> : null}
      {!loading && posts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line p-8 text-center">
          <p>{tr("emptyFeed")}</p>
          <Link href="/explore" className="mt-3 inline-block text-gold">
            {tr("explore")}
          </Link>
        </div>
      ) : null}
      {stream.map((item) => {
        if (item.kind === "ad_slot") {
          return (
            <SponsoredCard
              key={item.slotId}
              placement={item.placement || (item.surface === "feed" ? "feed" : "story")}
              placementId={item.placementId}
              creatorId={item.creatorId}
              context={item.context}
              viewerId={user.id}
              layout={item.placement === "story" ? "reel" : "feed"}
            />
          );
        }
        if (item.kind !== "post" || !item.post.id) return null;
        const showSuggested = item.source === "suggested" && !suggestedHeading;
        if (showSuggested) suggestedHeading = true;
        return (
          <div key={item.post.id} className="grid gap-4">
            {showSuggested ? <h2 className="text-sm text-gold">{tr("suggested")}</h2> : null}
            <PostCard
              post={item.post}
              onChange={(next: Post) => {
                if (!next.id) {
                  setItems((current) => current.filter((entry) => entry.kind !== "post" || entry.post.id !== item.post.id));
                  return;
                }
                setItems((current) =>
                  current.map((entry) => (entry.kind === "post" && entry.post.id === next.id ? { kind: "post", post: next, source: entry.source } : entry)),
                );
              }}
            />
          </div>
        );
      })}
      {cursor ? (
        <button className="rounded-full border border-line py-2 text-sm" onClick={() => load(cursor)}>
          {tr("loadMore")}
        </button>
      ) : null}
    </main>
  );
}
