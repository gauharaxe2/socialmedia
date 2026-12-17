/**
 * Sponsored inventory stays off unless Axe Ads is configured.
 * `enabled` here is the compile-time default. The API turns placements on
 * only when the server env vars are present, and clients render nothing
 * when their public key is missing.
 *
 * Feed, Stories, and Reels share one item union. While ads are off the API
 * must not emit `ad_slot`, and clients render unknown kinds as nothing.
 */
export const adsConfig = {
  enabled: false,
  provider: null as null | "axe-ads",
  reservedKind: "ad_slot" as const,
  surfaces: ["feed", "stories", "reels"] as const,
};

export const defaultAdCountry = "PK";

export const contentCategories = [
  "general",
  "fashion",
  "food",
  "retail",
  "technology",
  "education",
  "sports",
  "entertainment",
  "travel",
  "local-services",
] as const;

export type ContentCategory = (typeof contentCategories)[number];
export type AdSurface = (typeof adsConfig.surfaces)[number];
export type AxePlacement = "feed" | "story" | "banner";

const CREATOR_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const CATEGORY_KEYWORDS: Array<[ContentCategory, string[]]> = [
  ["food", ["food", "chai", "recipe", "biryani", "cafe", "چائے", "کھانا"]],
  ["fashion", ["fashion", "outfit", "ootd", "لباس"]],
  ["sports", ["cricket", "football", "psl", "fifa"]],
  ["travel", ["travel", "trip", "vacation", "flight"]],
  ["technology", ["software", "tech", "iphone", "android"]],
  ["education", ["university", "exam", "homework", "study"]],
  ["retail", ["sale", "discount", "bazaar", "shop"]],
  ["local-services", ["salon", "clinic", "plumber", "repair"]],
  ["entertainment", ["music", "film", "movie", "concert", "dance"]],
];

export type AdPlacement = {
  surface: AdSurface;
  everyN: number;
  frequencyCap: number;
  enabled: boolean;
  label: string;
  placement: AxePlacement;
  placementId: string;
};

export type AdBannerMeta = {
  enabled: boolean;
  placementId: string;
  label: string;
};

export type AdsMeta = {
  enabled: boolean;
  provider: null | "axe-ads";
  surfaces: readonly AdSurface[];
  placements: AdPlacement[];
  banner: AdBannerMeta;
};

export type AdSlotItem = {
  kind: "ad_slot";
  slotId: string;
  surface: AdSurface;
  placement?: AxePlacement;
  placementId?: string;
  creatorId?: string;
  label?: string;
  context?: {
    country: string;
    language: string;
    contentCategory: ContentCategory;
  };
};

export type CreatorEarnings = {
  enabled: boolean;
  currency: "USD" | "PKR";
  impressions: number;
  clicks: number;
  earningsMicros: string;
  publisherShareBps: number;
  from: string;
  to: string;
  source: "axe" | "ledger" | "off";
};

type SlotPost = {
  id: string;
  kind: string;
  caption: string;
  language: string;
  hashtags?: string[];
  author: { id: string };
};

type SlotSource = {
  kind: string;
  post?: SlotPost;
};

export type PlaceAdsOptions = {
  enabled: boolean;
  feedEvery: number;
  reelsEvery: number;
  country?: string;
  label?: string;
  feedPlacementId?: string;
  storyPlacementId?: string;
};

/** Drop reserved ad slots unless the master switch is on. */
export function withAdPolicy<T extends { kind: string }>(items: T[], adsEnabled: boolean): T[] {
  if (adsEnabled) return items;
  return items.filter((item) => item.kind !== "ad_slot");
}

export function axeCreatorId(id: string | null | undefined): string | null {
  if (!id) return null;
  return CREATOR_ID.test(id) ? id : null;
}

export function contentCategory(input: { caption?: string; hashtags?: string[]; kind?: string }): ContentCategory {
  const text = `${input.caption || ""} ${(input.hashtags || []).join(" ")}`.toLowerCase();
  for (const [category, words] of CATEGORY_KEYWORDS) {
    if (words.some((word) => text.includes(word.toLowerCase()))) return category;
  }
  if (input.kind === "video") return "entertainment";
  return "general";
}

export function axePublicConfig(env: {
  baseUrl?: string;
  appId?: string;
  publicKey?: string;
  feed?: string;
  story?: string;
  banner?: string;
}) {
  const baseUrl = (env.baseUrl || "").trim().replace(/\/$/, "");
  const appId = (env.appId || "").trim();
  const publicKey = (env.publicKey || "").trim();
  if (!baseUrl || !appId || !publicKey) return null;
  if (publicKey.startsWith("axe_sk_")) return null;
  return {
    baseUrl,
    appId,
    publicKey,
    placements: {
      feed: (env.feed || "").trim(),
      story: (env.story || "").trim(),
      banner: (env.banner || "").trim(),
    },
  };
}

export function shouldRecordImpression(visibleRatio: number, alreadyRecorded: boolean): boolean {
  return !alreadyRecorded && visibleRatio >= 0.5;
}

export function clickMayOpen(status: string): boolean {
  return status === "recorded" || status === "duplicate";
}

export function formatMicros(micros: string, currency: "USD" | "PKR" = "USD"): string {
  const amount = Number(micros);
  const major = Number.isFinite(amount) ? amount / 1_000_000 : 0;
  const formatted = major.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return currency === "PKR" ? `Rs ${formatted}` : `$${formatted}`;
}

export function sharePercent(bps: number): string {
  const percent = bps / 100;
  return `${percent.toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export function pakistanDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function shiftDay(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const utc = new Date(Date.UTC(year || 1970, (month || 1) - 1, date || 1));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function earningsWindow(from: string | undefined, to: string | undefined, today = pakistanDay()): { from: string; to: string } {
  const end = to && DAY.test(to) ? to : today;
  const start = from && DAY.test(from) ? from : shiftDay(end, -29);
  return start <= end ? { from: start, to: end } : { from: end, to: start };
}

function slotFor(post: SlotPost, surface: AdSurface, placement: AxePlacement, placementId: string, options: PlaceAdsOptions): AdSlotItem | null {
  const creatorId = axeCreatorId(post.author.id);
  if (!creatorId) return null;
  return {
    kind: "ad_slot",
    slotId: `${surface}:${post.id}`,
    surface,
    placement,
    placementId,
    creatorId,
    label: options.label || "Sponsored",
    context: {
      country: options.country || defaultAdCountry,
      language: post.language || "en",
      contentCategory: contentCategory({ caption: post.caption, hashtags: post.hashtags, kind: post.kind }),
    },
  };
}

/** Insert feed cards every N posts and story interstitials every N videos. Posts are never dropped. */
export function placeSponsoredSlots<T extends SlotSource>(items: T[], options: PlaceAdsOptions): Array<T | AdSlotItem> {
  if (!options.enabled) return items;
  const feedEvery = options.feedEvery;
  const reelsEvery = options.reelsEvery;
  if (feedEvery < 1 && reelsEvery < 1) return items;
  const next: Array<T | AdSlotItem> = [];
  let posts = 0;
  let videos = 0;
  for (const item of items) {
    next.push(item);
    if (item.kind !== "post" || !item.post) continue;
    posts += 1;
    const video = item.post.kind === "video";
    if (video) videos += 1;
    if (feedEvery > 0 && posts % feedEvery === 0) {
      const slot = slotFor(item.post, "feed", "feed", options.feedPlacementId || "", options);
      if (slot) next.push(slot);
    }
    if (video && reelsEvery > 0 && videos % reelsEvery === 0) {
      const slot = slotFor(item.post, "reels", "story", options.storyPlacementId || "", options);
      if (slot) next.push(slot);
    }
  }
  return next;
}

export function insertStoryInterstitials<T extends { id: string }>(
  stories: T[],
  everyN: number,
  enabled: boolean,
  creatorId: (story: T) => string,
): Array<{ kind: "story"; story: T } | { kind: "ad"; slotId: string; creatorId: string }> {
  const slides: Array<{ kind: "story"; story: T } | { kind: "ad"; slotId: string; creatorId: string }> = [];
  stories.forEach((story, index) => {
    slides.push({ kind: "story", story });
    const creator = axeCreatorId(creatorId(story));
    const between = enabled && everyN > 0 && (index + 1) % everyN === 0 && index < stories.length - 1;
    if (between && creator) slides.push({ kind: "ad", slotId: `story:${story.id}`, creatorId: creator });
  });
  return slides;
}
