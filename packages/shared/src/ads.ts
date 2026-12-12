/**
 * Axe Ads stays off for the MVP.
 * Feed, Stories, and Reels share one item union so a later provider can insert
 * `ad_slot` without changing list code. While `enabled` is false the API must
 * not emit that kind, and clients render unknown kinds as nothing.
 *
 * Do not flip `enabled` without Gauhar Nadeem's approval.
 */
export const adsConfig = {
  enabled: false,
  provider: null as null | "axe-ads",
  reservedKind: "ad_slot" as const,
  surfaces: ["feed", "stories", "reels"] as const,
};

export type AdSurface = (typeof adsConfig.surfaces)[number];

export type AdPlacement = {
  surface: AdSurface;
  everyN: number;
  frequencyCap: number;
  enabled: boolean;
  label: string;
};

export type AdsMeta = {
  enabled: false;
  provider: null | "axe-ads";
  surfaces: readonly AdSurface[];
  placements: AdPlacement[];
};

export type AdSlotItem = {
  kind: "ad_slot";
  slotId: string;
  surface: AdSurface;
};

/** Drop reserved ad slots unless the master switch is on. */
export function withAdPolicy<T extends { kind: string }>(items: T[], adsEnabled: boolean): T[] {
  if (adsEnabled) return items;
  return items.filter((item) => item.kind !== "ad_slot");
}
