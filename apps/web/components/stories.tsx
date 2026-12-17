"use client";

import { api } from "@/lib/api";
import { SponsoredCard } from "@/components/sponsored";
import { insertStoryInterstitials, type Lang, type StoryItem, type StoryRing } from "@snapglint/shared";
import { useEffect, useMemo, useState } from "react";
import { Avatar, useT } from "./ui";

export function StoryBar({
  rings,
  onPosted,
  storyAds,
  viewerId,
  lang,
}: {
  rings: StoryRing[];
  onPosted?: () => void;
  storyAds?: { everyN: number; placementId: string } | null;
  viewerId?: string | null;
  lang?: Lang;
}) {
  const tr = useT();
  const [active, setActive] = useState<StoryRing | null>(null);
  return (
    <>
      <div className="flex gap-4 overflow-x-auto px-1 pb-6 pt-2">
        <label className="grid w-20 shrink-0 justify-items-center gap-2 text-center text-xs">
          <span className="grid h-16 w-16 place-items-center rounded-full border border-dashed border-gold text-2xl text-gold">+</span>
          <span className="leading-8">{tr("yourStory")}</span>
          <input
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              await api.createStory(file, file.name);
              onPosted?.();
            }}
          />
        </label>
        {rings.map((ring) => (
          <button key={ring.user.id} className="grid w-20 shrink-0 justify-items-center gap-2 text-center text-xs" onClick={() => setActive(ring)}>
            <span className={`rounded-full p-[2px] ${ring.unseen ? "gold-ring" : "seen-ring"}`}>
              <span className="block rounded-full bg-bg p-[2px]">
                <Avatar user={ring.user} size={56} />
              </span>
            </span>
            <span dir="auto" className="line-clamp-2 w-full leading-8">
              {ring.user.displayName}
            </span>
          </button>
        ))}
      </div>
      {active ? (
        <StoryViewer ring={active} onClose={() => setActive(null)} storyAds={storyAds} viewerId={viewerId} lang={lang} />
      ) : null}
    </>
  );
}

function StoryViewer({
  ring,
  onClose,
  storyAds,
  viewerId,
  lang,
}: {
  ring: StoryRing;
  onClose: () => void;
  storyAds?: { everyN: number; placementId: string } | null;
  viewerId?: string | null;
  lang?: Lang;
}) {
  const tr = useT();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    api.userStories(ring.user.handle).then((result) => {
      setStories(result.stories);
      setIndex(0);
    });
  }, [ring.user.handle]);
  const everyN = storyAds?.everyN ?? 0;
  const adsOn = Boolean(storyAds?.placementId);
  const slides = useMemo(
    () => insertStoryInterstitials(stories, everyN, adsOn, (story) => story.author.id),
    [adsOn, everyN, stories],
  );
  const slide = slides[index];

  function go(next: number) {
    if (next >= slides.length) onClose();
    else if (next >= 0) setIndex(next);
  }

  useEffect(() => {
    const current = slides[index];
    if (!current || current.kind !== "story") return;
    api.viewStory(current.story.id).catch(() => undefined);
    if (current.story.mediaKind === "video") return;
    const timer = window.setTimeout(() => {
      if (index + 1 >= slides.length) onClose();
      else setIndex(index + 1);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [index, onClose, slides]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4 text-white">
      <button className="absolute end-4 top-4 z-20 rounded-full bg-white/10 px-3 py-1" onClick={onClose}>
        {tr("close")}
      </button>
      <div className="relative w-full max-w-md">
        <div className="mb-3 flex gap-1">
          {slides.map((item, itemIndex) => (
            <span
              key={item.kind === "story" ? item.story.id : item.slotId}
              className={`h-0.5 flex-1 rounded-full ${itemIndex <= index ? "bg-gold" : "bg-white/30"}`}
            />
          ))}
        </div>
        {!slide ? <p>{tr("stories")}</p> : null}
        {slide?.kind === "story" ? (
          <>
            <p className="mb-3 text-sm">{slide.story.author.displayName}</p>
            {slide.story.mediaKind === "video" ? (
              <video
                src={slide.story.mediaUrl}
                autoPlay
                controls
                className="max-h-[75vh] w-full rounded-2xl"
                onEnded={() => go(index + 1)}
              />
            ) : (
              <img src={slide.story.mediaUrl} alt="" className="max-h-[75vh] w-full rounded-2xl object-contain" />
            )}
            <button className="absolute inset-y-0 start-0 w-1/2" aria-label="Previous" onClick={() => go(index - 1)} />
            <button className="absolute inset-y-0 end-0 w-1/2" aria-label="Next" onClick={() => go(index + 1)} />
          </>
        ) : null}
        {slide?.kind === "ad" && storyAds ? (
          <div className="relative z-20">
            <SponsoredCard
              placement="story"
              placementId={storyAds.placementId}
              creatorId={slide.creatorId}
              viewerId={viewerId}
              layout="story"
              context={{ country: "PK", language: lang || "en", contentCategory: "entertainment" }}
              onEmpty={() => go(index + 1)}
            />
            <div className="mt-3 flex justify-between text-sm">
              <button onClick={() => go(index - 1)}>{tr("previous")}</button>
              <button onClick={() => go(index + 1)}>{tr("next")}</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
