"use client";

import { api } from "@/lib/api";
import type { StoryItem, StoryRing } from "@snapglint/shared";
import { useEffect, useState } from "react";
import { Avatar, useT } from "./ui";

export function StoryBar({ rings, onPosted }: { rings: StoryRing[]; onPosted?: () => void }) {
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
      {active ? <StoryViewer ring={active} onClose={() => setActive(null)} /> : null}
    </>
  );
}

function StoryViewer({ ring, onClose }: { ring: StoryRing; onClose: () => void }) {
  const tr = useT();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    api.userStories(ring.user.handle).then((result) => setStories(result.stories));
  }, [ring.user.handle]);
  const story = stories[index];
  useEffect(() => {
    if (!story) return;
    api.viewStory(story.id).catch(() => undefined);
    if (story.mediaKind === "video") return;
    const timer = window.setTimeout(() => {
      if (index + 1 < stories.length) setIndex(index + 1);
      else onClose();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [story, index, stories.length, onClose]);
  if (!story) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-navy/90 text-white">
        <button className="absolute end-4 top-4" onClick={onClose}>
          {tr("close")}
        </button>
        <p>{tr("stories")}</p>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4 text-white">
      <button className="absolute end-4 top-4 z-10 rounded-full bg-white/10 px-3 py-1" onClick={onClose}>
        {tr("close")}
      </button>
      <div className="relative w-full max-w-md">
        <div className="mb-3 flex gap-1">
          {stories.map((item, itemIndex) => (
            <span key={item.id} className={`h-0.5 flex-1 rounded-full ${itemIndex <= index ? "bg-gold" : "bg-white/30"}`} />
          ))}
        </div>
        <p className="mb-3 text-sm">{story.author.displayName}</p>
        {story.mediaKind === "video" ? (
          <video src={story.mediaUrl} autoPlay controls className="max-h-[75vh] w-full rounded-2xl" onEnded={() => (index + 1 < stories.length ? setIndex(index + 1) : onClose())} />
        ) : (
          <img src={story.mediaUrl} alt="" className="max-h-[75vh] w-full rounded-2xl object-contain" />
        )}
        <button className="absolute inset-y-0 start-0 w-1/2" aria-label="Previous" onClick={() => setIndex((value) => Math.max(0, value - 1))} />
        <button className="absolute inset-y-0 end-0 w-1/2" aria-label="Next" onClick={() => (index + 1 < stories.length ? setIndex(index + 1) : onClose())} />
      </div>
    </div>
  );
}
