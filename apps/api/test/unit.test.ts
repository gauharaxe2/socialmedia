import { adsConfig, brand, decodeCursor, encodeCursor, exploreScore, extractHashtags, foldSearch, withAdPolicy } from "@snapglint/shared";
import { afterAll, describe, expect, it } from "vitest";
import { closeCache, rateLimit } from "../src/cache";

describe("shared text and feed policy", () => {
  it("folds roman urdu chai variants and keeps urdu script", () => {
    expect(foldSearch("Chaae")).toBe("chai");
    expect(foldSearch("chaay")).toBe("chai");
    expect(foldSearch("chai")).toBe("chai");
    expect(foldSearch("لاہور")).toContain("لاہور");
  });

  it("extracts english and urdu hashtags", () => {
    expect(extractHashtags("Evening #Lahore #لاہور")).toEqual(["lahore", "لاہور"]);
  });

  it("round-trips cursors", () => {
    const cursor = encodeCursor({ at: "2026-01-01T00:00:00.000Z", id: "abc" });
    expect(decodeCursor(cursor)).toEqual({ at: "2026-01-01T00:00:00.000Z", id: "abc" });
    expect(decodeCursor("nope")).toBeNull();
  });

  it("scores a language match higher than the same post in another language", () => {
    const post = {
      createdAt: new Date().toISOString(),
      likeCount: 2,
      commentCount: 1,
      saveCount: 0,
      viewCount: 10,
      language: "ur",
    };
    expect(exploreScore(post, "ur")).toBeGreaterThan(exploreScore(post, "en"));
  });

  it("keeps the brand name and ads switch in one place", () => {
    expect(brand.name.length).toBeGreaterThan(1);
    expect(adsConfig.enabled).toBe(false);
    expect(adsConfig.surfaces).toEqual(["feed", "stories", "reels"]);
  });

  it("strips reserved ad slots while ads are off", () => {
    const items = [
      { kind: "story_tray" },
      { kind: "post" },
      { kind: "ad_slot", slotId: "s1", surface: "feed" },
    ];
    expect(withAdPolicy(items, false).map((item) => item.kind)).toEqual(["story_tray", "post"]);
    expect(withAdPolicy(items, true)).toHaveLength(3);
  });

  afterAll(async () => {
    await closeCache();
  });

  it("rate limits with the cache, including the memory fallback path", async () => {
    const key = `unit-${Date.now()}`;
    expect(await rateLimit(key, 2, 60)).toBe(true);
    expect(await rateLimit(key, 2, 60)).toBe(true);
    expect(await rateLimit(key, 2, 60)).toBe(false);
  });
});
