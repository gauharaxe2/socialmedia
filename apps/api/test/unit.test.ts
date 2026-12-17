import { createHmac } from "node:crypto";
import { AxeAdsClient } from "axe-ads-sdk";
import {
  adsConfig,
  axePublicConfig,
  brand,
  clickMayOpen,
  contentCategory,
  decodeCursor,
  earningsWindow,
  encodeCursor,
  exploreScore,
  extractHashtags,
  foldSearch,
  formatMicros,
  insertStoryInterstitials,
  pakistanDay,
  placeSponsoredSlots,
  shiftDay,
  shouldRecordImpression,
  withAdPolicy,
} from "@snapglint/shared";
import { afterAll, describe, expect, it } from "vitest";
import { readAxeServerConfig, reviewWebhook } from "../src/axe-config";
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

  it("keeps every post when it inserts sponsored slots", () => {
    const posts = ["a", "b", "c", "d"].map((id, index) => ({
      kind: "post" as const,
      post: {
        id,
        kind: index === 2 ? "video" : "photo",
        caption: id === "b" ? "Evening #chai" : "Quiet street",
        language: "en",
        hashtags: id === "b" ? ["chai"] : [],
        author: { id: "11111111-1111-1111-1111-111111111111" },
      },
    }));
    const items = [{ kind: "story_tray" as const }, ...posts];
    expect(placeSponsoredSlots(items, { enabled: false, feedEvery: 1, reelsEvery: 1 }).map((item) => item.kind)).toEqual([
      "story_tray",
      "post",
      "post",
      "post",
      "post",
    ]);
    const placed = placeSponsoredSlots(items, {
      enabled: true,
      feedEvery: 2,
      reelsEvery: 1,
      country: "PK",
      feedPlacementId: "plc_feed",
      storyPlacementId: "plc_story",
    });
    expect(placed.filter((item) => item.kind === "post")).toHaveLength(4);
    const slots = placed.filter((item) => item.kind === "ad_slot");
    expect(slots.map((item) => (item.kind === "ad_slot" ? item.slotId : ""))).toEqual(["feed:b", "reels:c", "feed:d"]);
    const chai = slots.find((item) => item.kind === "ad_slot" && item.slotId === "feed:b");
    expect(chai && chai.kind === "ad_slot" ? chai.context?.contentCategory : "").toBe("food");
    expect(chai && chai.kind === "ad_slot" ? chai.creatorId : "").toBe("11111111-1111-1111-1111-111111111111");
    expect(placeSponsoredSlots(posts, { enabled: true, feedEvery: 2, reelsEvery: 1, country: "PK" }).some((item) => item.kind === "ad_slot" && "creatorId" in item && item.creatorId === "bad id")).toBe(false);
  });

  it("skips a slot when the creator id cannot be signed", () => {
    const placed = placeSponsoredSlots(
      [{ kind: "post", post: { id: "a", kind: "photo", caption: "", language: "en", author: { id: "bad id" } } }],
      { enabled: true, feedEvery: 1, reelsEvery: 0 },
    );
    expect(placed).toHaveLength(1);
  });

  it("puts a story interstitial between stories, not after the last one", () => {
    const stories = ["s1", "s2", "s3", "s4", "s5", "s6"].map((id) => ({ id, authorId: "author_1" }));
    expect(insertStoryInterstitials(stories, 5, false, (story) => story.authorId).filter((slide) => slide.kind === "ad")).toHaveLength(0);
    const slides = insertStoryInterstitials(stories, 5, true, (story) => story.authorId);
    expect(slides.filter((slide) => slide.kind === "story")).toHaveLength(6);
    expect(slides.filter((slide) => slide.kind === "ad")).toHaveLength(1);
    expect(slides[5]).toMatchObject({ kind: "ad", creatorId: "author_1" });
    expect(insertStoryInterstitials(stories.slice(0, 5), 5, true, (story) => story.authorId).some((slide) => slide.kind === "ad")).toBe(false);
  });

  it("classifies page context and formats the creator share", () => {
    expect(contentCategory({ caption: "winter #chai", hashtags: ["chai"] })).toBe("food");
    expect(contentCategory({ caption: "hello", kind: "video" })).toBe("entertainment");
    expect(contentCategory({ caption: "hello", kind: "photo" })).toBe("general");
    expect(formatMicros("2800")).toBe("$0.0028");
    expect(formatMicros("1000000", "USD")).toBe("$1.00");
    expect(shouldRecordImpression(0.5, false)).toBe(true);
    expect(shouldRecordImpression(0.49, false)).toBe(false);
    expect(shouldRecordImpression(1, true)).toBe(false);
    expect(clickMayOpen("recorded")).toBe(true);
    expect(clickMayOpen("duplicate")).toBe(true);
    expect(clickMayOpen("rejected")).toBe(false);
  });

  it("turns Axe Ads on only when the server secret and the client public key are present", () => {
    expect(readAxeServerConfig({}).enabled).toBe(false);
    expect(readAxeServerConfig({ AXE_ADS_API_BASE: "https://ads.example", AXE_ADS_APP_ID: "app", AXE_ADS_SECRET_KEY: "axe_pk_public" }).enabled).toBe(false);
    const on = readAxeServerConfig({
      AXE_ADS_API_BASE: "https://ads.example/",
      AXE_ADS_APP_ID: "app_demo_snap_glint",
      AXE_ADS_SECRET_KEY: "axe_sk_test_secret",
      AXE_ADS_PLACEMENT_FEED: "plc_feed",
      AXE_ADS_WEBHOOK_SECRET: "whsec",
    });
    expect(on.enabled).toBe(true);
    expect(on.baseUrl).toBe("https://ads.example");
    expect(on.feed).toBe(true);
    expect(on.story).toBe(false);
    expect(on.webhook).toBe(true);
    expect(on.secretKey.startsWith("axe_sk_")).toBe(true);
    expect(axePublicConfig({ baseUrl: "https://ads.example", appId: "app", publicKey: "axe_sk_test_secret" })).toBeNull();
    expect(axePublicConfig({ baseUrl: "https://ads.example", appId: "app", publicKey: "axe_pk_test_public" })?.publicKey).toBe("axe_pk_test_public");
    expect(pakistanDay(new Date("2026-12-17T18:30:00.000Z"))).toBe("2026-12-17");
    expect(pakistanDay(new Date("2026-12-17T19:30:00.000Z"))).toBe("2026-12-18");
    expect(shiftDay("2026-12-17", -29)).toBe("2026-11-18");
    expect(earningsWindow("2026-12-20", "2026-12-01", "2026-12-17")).toEqual({ from: "2026-12-01", to: "2026-12-20" });
  });

  it("requests an ad without calling fetch as a method", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = function (this: unknown) {
      if (this && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response(JSON.stringify({ request_id: null, ad: null, reason: "no_fill" }), { status: 200 }));
    } as typeof fetch;
    try {
      const fill = await new AxeAdsClient({ baseUrl: "https://ads.example", apiKey: "axe_pk_test" }).requestAd({ placement: "feed" });
      expect(fill.reason).toBe("no_fill");
      expect(fill.ad).toBeNull();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("verifies the Axe webhook signature before accepting an event", async () => {
    const raw = JSON.stringify({
      id: "evt_1",
      type: "ad.impression",
      impression_id: "imp_1",
      creator_id: "creator_1",
      publisher_share_micros: "2800",
      billed_micros: "4000",
      platform_share_micros: "1200",
    });
    const signature = `sha256=${createHmac("sha256", "whsec").update(raw).digest("hex")}`;
    const good = await reviewWebhook({ secret: "whsec", raw, signature, body: JSON.parse(raw) });
    expect(good.status).toBe(200);
    expect(good.event?.publisherShareMicros).toBe("2800");
    expect(good.event?.impressionId).toBe("imp_1");
    const flipped = `sha256=${signature.startsWith("sha256=0") ? "1" : "0"}${signature.slice("sha256=".length + 1)}`;
    expect((await reviewWebhook({ secret: "whsec", raw, signature: flipped, body: JSON.parse(raw) })).status).toBe(401);
    expect((await reviewWebhook({ secret: "", raw, signature, body: JSON.parse(raw) })).status).toBe(404);
    const badBody = JSON.stringify({ type: "nope", impression_id: "imp_1" });
    const badSignature = `sha256=${createHmac("sha256", "whsec").update(badBody).digest("hex")}`;
    expect((await reviewWebhook({ secret: "whsec", raw: badBody, signature: badSignature, body: JSON.parse(badBody) })).status).toBe(400);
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
