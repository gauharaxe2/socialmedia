import { createHmac } from "node:crypto";
import { brand } from "@snapglint/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { cache, closeCache } from "../src/cache";
import { pool } from "../src/db";
import { migrate } from "../src/migrate";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function multipart(filename: string, type: string, data: Buffer) {
  const boundary = "----snapglintform";
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

describe("API", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    await migrate();
    app = await buildApp();
  });

  beforeEach(async () => {
    for (const key of [
      "AXE_ADS_API_BASE",
      "AXE_ADS_APP_ID",
      "AXE_ADS_SECRET_KEY",
      "AXE_ADS_WEBHOOK_SECRET",
      "AXE_ADS_PLACEMENT_FEED",
      "AXE_ADS_PLACEMENT_STORY",
      "AXE_ADS_PLACEMENT_BANNER",
    ]) {
      delete process.env[key];
    }
    await pool.query("TRUNCATE users CASCADE");
    await pool.query("TRUNCATE axe_ad_events");
    await pool.query(
      `UPDATE ad_placements SET enabled = false,
         every_n = CASE surface WHEN 'feed' THEN 8 WHEN 'stories' THEN 5 ELSE 6 END`,
    );
    await cache.reset();
  });

  afterAll(async () => {
    await app.close();
    await closeCache();
    await pool.end();
  });

  async function signup(handle: string, language: "en" | "ur" = "en") {
    const response = await app.inject({
      method: "POST",
      url: "/auth/signup",
      payload: {
        email: `${handle}@test.local`,
        password: "password1",
        handle,
        displayName: handle,
        language,
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json() as { token: string; user: { id: string; handle: string; role: string } };
  }

  async function upload(token: string) {
    const form = multipart("dot.png", "image/png", PNG);
    const response = await app.inject({
      method: "POST",
      url: "/media",
      headers: { ...form.headers, authorization: `Bearer ${token}` },
      payload: form.payload,
    });
    expect(response.statusCode).toBe(200);
    return response.json() as { id: string; url: string };
  }

  async function publish(token: string, caption: string, mediaIds: string[], language?: "en" | "ur") {
    const response = await app.inject({
      method: "POST",
      url: "/posts",
      headers: { authorization: `Bearer ${token}` },
      payload: { caption, mediaIds, language },
    });
    expect(response.statusCode).toBe(201);
    return response.json() as { id: string; kind: string; media: { url: string }[]; hashtags: string[] };
  }

  it("signs up, logs in, and rejects a revoked session", async () => {
    const created = await signup("glint.user");
    const me = await app.inject({ url: "/auth/me", headers: { authorization: `Bearer ${created.token}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json().handle).toBe("glint.user");
    expect(me.json().email).toBe("glint.user@test.local");

    const logout = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { authorization: `Bearer ${created.token}` },
    });
    expect(logout.statusCode).toBe(204);
    const again = await app.inject({ url: "/auth/me", headers: { authorization: `Bearer ${created.token}` } });
    expect(again.statusCode).toBe(401);

    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "glint.user@test.local", password: "password1" },
    });
    expect(login.statusCode).toBe(200);
  });

  it("rejects a duplicate handle", async () => {
    await signup("twin");
    const response = await app.inject({
      method: "POST",
      url: "/auth/signup",
      payload: { email: "other@test.local", password: "password1", handle: "twin", displayName: "Twin" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("serves a following feed in chronological order with likes, comments, saves, and carousels", async () => {
    const aisha = await signup("aisha");
    const omar = await signup("omar");
    await app.inject({
      method: "POST",
      url: "/users/omar/follow",
      headers: { authorization: `Bearer ${aisha.token}` },
    });
    const firstMedia = await upload(omar.token);
    const older = await publish(omar.token, "Older rooftop #Lahore", [firstMedia.id]);
    const second = await upload(omar.token);
    const third = await upload(omar.token);
    const newer = await publish(omar.token, "Newer sea #Karachi", [second.id, third.id]);
    expect(newer.kind).toBe("carousel");
    await pool.query(`UPDATE posts SET created_at = now() - interval '10 minutes' WHERE id = $1`, [older.id]);
    await cache.reset();

    const feed = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${aisha.token}` } });
    expect(feed.statusCode).toBe(200);
    const body = feed.json();
    expect(body.ads.enabled).toBe(false);
    expect(body.items.some((item: { kind: string }) => item.kind === "ad_slot")).toBe(false);
    expect(body.items[0].kind).toBe("story_tray");
    const posts = body.items.filter((item: { kind: string }) => item.kind === "post").map((item: { post: { id: string } }) => item.post.id);
    expect(posts).toEqual([newer.id, older.id]);

    const liked = await app.inject({
      method: "POST",
      url: `/posts/${newer.id}/like`,
      headers: { authorization: `Bearer ${aisha.token}` },
    });
    expect(liked.json().liked).toBe(true);
    expect(liked.json().likeCount).toBe(1);
    const again = await app.inject({
      method: "POST",
      url: `/posts/${newer.id}/like`,
      headers: { authorization: `Bearer ${aisha.token}` },
    });
    expect(again.json().likeCount).toBe(1);

    const saved = await app.inject({
      method: "POST",
      url: `/posts/${older.id}/save`,
      headers: { authorization: `Bearer ${aisha.token}` },
    });
    expect(saved.json().saved).toBe(true);

    const comment = await app.inject({
      method: "POST",
      url: `/posts/${newer.id}/comments`,
      headers: { authorization: `Bearer ${aisha.token}` },
      payload: { body: "شاندار روشنی" },
    });
    expect(comment.statusCode).toBe(201);
    const notes = await app.inject({ url: "/notifications", headers: { authorization: `Bearer ${omar.token}` } });
    expect(notes.json().notifications.some((item: { kind: string }) => item.kind === "like")).toBe(true);
    expect(notes.json().notifications.some((item: { kind: string }) => item.kind === "comment")).toBe(true);

    const file = await app.inject({ method: "GET", url: new URL(firstMedia.url).pathname + new URL(firstMedia.url).search });
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toContain("image/png");
  });

  it("shows media from people you follow and from at most five suggestions", async () => {
    const aisha = await signup("aisha");
    const omar = await signup("omar");
    await app.inject({
      method: "POST",
      url: "/users/omar/follow",
      headers: { authorization: `Bearer ${aisha.token}` },
    });
    const followed = await publish(omar.token, "From someone followed", [(await upload(omar.token)).id]);
    const suggested: string[] = [];
    for (let index = 1; index <= 5; index += 1) {
      const person = await signup(`suggest${index}`);
      suggested.push(await publish(person.token, `Suggested ${index}`, [(await upload(person.token)).id]).then((post) => post.id));
    }
    const outside = await signup("outside");
    const hidden = await publish(outside.token, "Not in the suggestion set", [(await upload(outside.token)).id]);
    await cache.reset();

    const feed = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${aisha.token}` } });
    const posts = feed.json().items.filter((item: { kind: string }) => item.kind === "post");
    const ids = posts.map((item: { post: { id: string } }) => item.post.id);
    expect(ids).toContain(followed.id);
    expect(ids).toEqual(expect.arrayContaining(suggested));
    expect(ids).not.toContain(hidden.id);
    expect(posts.find((item: { post: { id: string } }) => item.post.id === followed.id).source).toBe("following");
    expect(posts.find((item: { post: { id: string } }) => item.post.id === suggested[0]).source).toBe("suggested");
  });

  it("hides private posts until a follow request is accepted, and hides blocked accounts", async () => {
    const viewer = await signup("viewer");
    const quiet = await signup("quiet");
    await app.inject({
      method: "PATCH",
      url: "/me",
      headers: { authorization: `Bearer ${quiet.token}` },
      payload: { isPrivate: true },
    });
    const media = await upload(quiet.token);
    const post = await publish(quiet.token, "Notebook", [media.id]);
    await app.inject({
      method: "POST",
      url: "/users/quiet/follow",
      headers: { authorization: `Bearer ${viewer.token}` },
    });
    const pending = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${viewer.token}` } });
    const pendingIds = pending
      .json()
      .items.filter((item: { kind: string }) => item.kind === "post")
      .map((item: { post: { id: string } }) => item.post.id);
    expect(pendingIds).not.toContain(post.id);

    const requests = await app.inject({
      url: "/me/follow-requests",
      headers: { authorization: `Bearer ${quiet.token}` },
    });
    expect(requests.json().requests).toHaveLength(1);
    await app.inject({
      method: "POST",
      url: "/me/follow-requests/viewer/accept",
      headers: { authorization: `Bearer ${quiet.token}` },
    });
    const accepted = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${viewer.token}` } });
    const acceptedIds = accepted
      .json()
      .items.filter((item: { kind: string }) => item.kind === "post")
      .map((item: { post: { id: string } }) => item.post.id);
    expect(acceptedIds).toContain(post.id);

    await app.inject({
      method: "POST",
      url: "/users/quiet/block",
      headers: { authorization: `Bearer ${viewer.token}` },
    });
    const blocked = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${viewer.token}` } });
    const blockedIds = blocked
      .json()
      .items.filter((item: { kind: string }) => item.kind === "post")
      .map((item: { post: { id: string } }) => item.post.id);
    expect(blockedIds).not.toContain(post.id);
  });

  it("expires stories after 24 hours and shows a fresh story on the tray", async () => {
    const teller = await signup("teller");
    const fan = await signup("fan");
    await app.inject({
      method: "POST",
      url: "/users/teller/follow",
      headers: { authorization: `Bearer ${fan.token}` },
    });
    const form = multipart("story.png", "image/png", PNG);
    const created = await app.inject({
      method: "POST",
      url: "/stories",
      headers: { ...form.headers, authorization: `Bearer ${teller.token}` },
      payload: form.payload,
    });
    expect(created.statusCode).toBe(201);
    const story = created.json() as { id: string; expiresAt: string };
    expect(new Date(story.expiresAt).getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);

    const tray = await app.inject({ url: "/stories/tray", headers: { authorization: `Bearer ${fan.token}` } });
    expect(tray.json().users.some((ring: { storyIds: string[] }) => ring.storyIds.includes(story.id))).toBe(true);

    await pool.query(`UPDATE stories SET expires_at = now() - interval '1 hour' WHERE id = $1`, [story.id]);
    const later = await app.inject({ url: "/stories/tray", headers: { authorization: `Bearer ${fan.token}` } });
    expect(later.json().users.some((ring: { storyIds: string[] }) => ring.storyIds.includes(story.id))).toBe(false);
  });

  it("searches usernames, roman urdu, and urdu hashtags", async () => {
    const author = await signup("saira", "ur");
    const media = await upload(author.token);
    await publish(author.token, "Evening chaae on the roof #لاہور #chai", [media.id], "ur");
    const byName = await app.inject({ url: "/search?q=sair" });
    expect(byName.json().users.some((user: { handle: string }) => user.handle === "saira")).toBe(true);
    const byFold = await app.inject({ url: "/search?q=chaae" });
    expect(byFold.json().posts.length).toBeGreaterThan(0);
    const byTag = await app.inject({ url: "/search?q=%23%D9%84%D8%A7%DB%81%D9%88%D8%B1" });
    expect(byTag.json().hashtags.some((tag: { tag: string }) => tag.tag === "لاہور")).toBe(true);
    expect(byTag.json().posts.length).toBeGreaterThan(0);
  });

  it("delivers a direct message and a notification", async () => {
    const aisha = await signup("aisha.dm");
    const saira = await signup("saira.dm");
    const opened = await app.inject({
      method: "POST",
      url: "/conversations",
      headers: { authorization: `Bearer ${aisha.token}` },
      payload: { handle: "saira.dm" },
    });
    expect(opened.statusCode).toBe(201);
    const conversation = opened.json() as { id: string; pending: boolean };
    expect(conversation.pending).toBe(true);
    const sent = await app.inject({
      method: "POST",
      url: `/conversations/${conversation.id}/messages`,
      headers: { authorization: `Bearer ${aisha.token}` },
      payload: { body: "السلام علیکم" },
    });
    expect(sent.statusCode).toBe(201);
    const inbox = await app.inject({
      url: `/conversations/${conversation.id}/messages`,
      headers: { authorization: `Bearer ${saira.token}` },
    });
    expect(inbox.json().messages).toHaveLength(1);
    expect(inbox.json().messages[0].body).toBe("السلام علیکم");
    const notes = await app.inject({ url: "/notifications", headers: { authorization: `Bearer ${saira.token}` } });
    expect(notes.json().notifications.some((item: { kind: string }) => item.kind === "dm")).toBe(true);
  });

  it("keeps ad slots out of the feed even if a placement row is enabled", async () => {
    const user = await signup("reader");
    await pool.query("UPDATE ad_placements SET enabled = true");
    const feed = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${user.token}` } });
    const meta = await app.inject({ url: "/meta" });
    expect(meta.json().brand).toBe(brand.name);
    expect(meta.json().ads.enabled).toBe(false);
    expect(meta.json().ads.placements.every((row: { enabled: boolean }) => row.enabled === false)).toBe(true);
    expect(feed.json().items.some((item: { kind: string }) => item.kind === "ad_slot")).toBe(false);
  });

  it("lets an admin review a report and hides the queue from everyone else", async () => {
    const reporter = await signup("reporter");
    const author = await signup("author");
    const media = await upload(author.token);
    const post = await publish(author.token, "A quiet street", [media.id]);
    const report = await app.inject({
      method: "POST",
      url: "/reports",
      headers: { authorization: `Bearer ${reporter.token}` },
      payload: { targetType: "post", targetId: post.id, reason: "spam", details: "Demo report" },
    });
    expect(report.statusCode).toBe(201);
    const denied = await app.inject({ url: "/moderation/queue", headers: { authorization: `Bearer ${reporter.token}` } });
    expect(denied.statusCode).toBe(403);
    await pool.query(`UPDATE users SET role = 'admin' WHERE handle = 'reporter'`);
    const queue = await app.inject({ url: "/moderation/queue", headers: { authorization: `Bearer ${reporter.token}` } });
    expect(queue.statusCode).toBe(200);
    expect(queue.json().reports).toHaveLength(1);
    const reportId = queue.json().reports[0].id as string;
    const dismissed = await app.inject({
      method: "POST",
      url: `/moderation/reports/${reportId}`,
      headers: { authorization: `Bearer ${reporter.token}` },
      payload: { action: "dismiss", note: "Looks fine" },
    });
    expect(dismissed.statusCode).toBe(204);
    const after = await app.inject({ url: "/moderation/queue", headers: { authorization: `Bearer ${reporter.token}` } });
    expect(after.json().reports).toHaveLength(0);
  });

  it("changes a username and signs in with Google, Meta, X, and Microsoft in dev mode", async () => {
    const person = await signup("renamer");
    const renamed = await app.inject({
      method: "PATCH",
      url: "/me/username",
      headers: { authorization: `Bearer ${person.token}` },
      payload: { handle: "renamed.user" },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().handle).toBe("renamed.user");
    expect(renamed.json().usernameSet).toBe(true);

    await signup("takenname");
    const conflict = await app.inject({
      method: "PATCH",
      url: "/me/username",
      headers: { authorization: `Bearer ${person.token}` },
      payload: { handle: "takenname" },
    });
    expect(conflict.statusCode).toBe(409);

    for (const provider of ["google", "meta", "x", "microsoft"]) {
      const prepared = await app.inject({
        method: "POST",
        url: `/auth/oauth/${provider}/prepare`,
        headers: { authorization: `Bearer ${person.token}` },
      });
      expect(prepared.statusCode).toBe(200);
      expect(prepared.json().mode).toBe("dev");
      const dev = await app.inject({
        method: "POST",
        url: "/auth/oauth/dev",
        payload: { provider, state: prepared.json().state, displayName: provider },
      });
      expect(dev.statusCode).toBe(200);
      const session = await app.inject({
        method: "POST",
        url: "/auth/oauth/exchange",
        payload: { code: dev.json().code },
      });
      expect(session.statusCode).toBe(200);
      expect(session.json().user.id).toBe(person.user.id);
      expect(session.json().user.connectedProviders).toContain(provider);
    }

    const fresh = await app.inject({ method: "POST", url: "/auth/oauth/google/prepare" });
    const created = await app.inject({
      method: "POST",
      url: "/auth/oauth/dev",
      payload: { provider: "google", state: fresh.json().state, displayName: "Ada" },
    });
    const ada = await app.inject({
      method: "POST",
      url: "/auth/oauth/exchange",
      payload: { code: created.json().code },
    });
    expect(ada.json().user.usernameSet).toBe(true);
    expect(ada.json().user.id).toBe(person.user.id);

    const soloPrep = await app.inject({ method: "POST", url: "/auth/oauth/x/prepare" });
    await pool.query(`DELETE FROM oauth_accounts WHERE provider = 'x'`);
    const soloDev = await app.inject({
      method: "POST",
      url: "/auth/oauth/dev",
      payload: { provider: "x", state: soloPrep.json().state, displayName: "Solo" },
    });
    const solo = await app.inject({
      method: "POST",
      url: "/auth/oauth/exchange",
      payload: { code: soloDev.json().code },
    });
    expect(solo.json().user.usernameSet).toBe(false);
    expect(solo.json().user.passwordSet).toBe(false);
    const replay = await app.inject({
      method: "POST",
      url: "/auth/oauth/exchange",
      payload: { code: soloDev.json().code },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().user.id).toBe(solo.json().user.id);
    const rejected = await app.inject({
      method: "POST",
      url: "/auth/oauth/google/session",
      payload: { idToken: "not-a-google-token" },
    });
    expect(rejected.statusCode).toBe(401);
    const blocked = await app.inject({
      method: "DELETE",
      url: "/me/oauth/x",
      headers: { authorization: `Bearer ${solo.json().token}` },
    });
    expect(blocked.statusCode).toBe(400);
    const named = await app.inject({
      method: "PATCH",
      url: "/me/username",
      headers: { authorization: `Bearer ${solo.json().token}` },
      payload: { handle: "solo.x" },
    });
    expect(named.statusCode).toBe(200);
    expect(named.json().handle).toBe("solo.x");
  });

  it("inserts a sponsored slot for the post author when Axe Ads is configured", async () => {
    process.env.AXE_ADS_API_BASE = "https://ads.example";
    process.env.AXE_ADS_APP_ID = "app_demo_snap_glint";
    process.env.AXE_ADS_SECRET_KEY = "axe_sk_test_demo";
    process.env.AXE_ADS_PLACEMENT_FEED = "plc_demo_snap_feed";
    process.env.AXE_ADS_PLACEMENT_STORY = "plc_demo_snap_story";
    const author = await signup("brand");
    const reader = await signup("reader.ads");
    await app.inject({
      method: "POST",
      url: "/users/brand/follow",
      headers: { authorization: `Bearer ${reader.token}` },
    });
    await pool.query("UPDATE ad_placements SET every_n = 1 WHERE surface = 'feed'");
    const firstMedia = await upload(author.token);
    const older = await publish(author.token, "Older rooftop", [firstMedia.id]);
    const secondMedia = await upload(author.token);
    const newer = await publish(author.token, "Evening #chai", [secondMedia.id]);
    await pool.query(`UPDATE posts SET created_at = now() - interval '10 minutes' WHERE id = $1`, [older.id]);
    await cache.reset();

    const feed = await app.inject({ url: "/feed", headers: { authorization: `Bearer ${reader.token}` } });
    expect(feed.statusCode).toBe(200);
    const body = feed.json();
    expect(body.ads.enabled).toBe(true);
    expect(body.ads.provider).toBe("axe-ads");
    expect(body.ads.banner.enabled).toBe(false);
    const posts = body.items.filter((item: { kind: string }) => item.kind === "post").map((item: { post: { id: string } }) => item.post.id);
    expect(posts).toEqual([newer.id, older.id]);
    const slots = body.items.filter((item: { kind: string }) => item.kind === "ad_slot");
    expect(slots).toHaveLength(2);
    expect(slots.every((slot: { creatorId: string; placement: string; context: { country: string } }) => slot.creatorId === author.user.id && slot.placement === "feed" && slot.context.country === "PK")).toBe(true);
    expect(slots[0].context.contentCategory).toBe("food");
    expect(JSON.stringify(body)).not.toContain("axe_sk_");
    const health = await app.inject({ url: "/health" });
    expect(health.json().adsEnabled).toBe(true);
    expect(JSON.stringify(health.json())).not.toContain("axe_sk_");
  });

  it("stores a signed Axe webhook once and serves creator earnings", async () => {
    const creator = await signup("earner");
    const off = await app.inject({ url: "/me/earnings", headers: { authorization: `Bearer ${creator.token}` } });
    expect(off.statusCode).toBe(200);
    expect(off.json().enabled).toBe(false);
    expect(off.json().source).toBe("off");

    const closed = await app.inject({ method: "POST", url: "/webhooks/axe", payload: { type: "ad.impression", impression_id: "imp_1" } });
    expect(closed.statusCode).toBe(404);

    process.env.AXE_ADS_WEBHOOK_SECRET = "whsec_test";
    const raw = JSON.stringify({
      id: "evt_1",
      type: "ad.impression",
      created_at: "2026-12-17T10:00:00.000Z",
      app_id: "app_demo_snap_glint",
      placement_id: "plc_demo_snap_feed",
      placement: "feed",
      creator_id: creator.user.id,
      impression_id: "imp_earn_1",
      campaign_id: "cmp_1",
      creative_id: "cr_1",
      currency: "USD",
      billed_micros: "4000",
      publisher_share_micros: "2800",
      platform_share_micros: "1200",
    });
    const signature = `sha256=${createHmac("sha256", "whsec_test").update(raw).digest("hex")}`;
    const rejected = await app.inject({
      method: "POST",
      url: "/webhooks/axe",
      headers: { "content-type": "application/json", "x-axe-signature": "sha256=deadbeef" },
      payload: raw,
    });
    expect(rejected.statusCode).toBe(401);
    const stored = await app.inject({
      method: "POST",
      url: "/webhooks/axe",
      headers: { "content-type": "application/json", "x-axe-event": "ad.impression", "x-axe-signature": signature },
      payload: raw,
    });
    expect(stored.statusCode).toBe(200);
    expect(stored.json().status).toBe("stored");
    const again = await app.inject({
      method: "POST",
      url: "/webhooks/axe",
      headers: { "content-type": "application/json", "x-axe-signature": signature },
      payload: raw,
    });
    expect(again.json().status).toBe("duplicate");
    const rows = await pool.query(`SELECT count(*)::int AS n FROM axe_ad_events WHERE impression_id = 'imp_earn_1'`);
    expect(rows.rows[0].n).toBe(1);

    const click = JSON.stringify({ ...JSON.parse(raw), id: "evt_2", type: "ad.click", publisher_share_micros: "175000" });
    const clickSignature = `sha256=${createHmac("sha256", "whsec_test").update(click).digest("hex")}`;
    const clicked = await app.inject({
      method: "POST",
      url: "/webhooks/axe",
      headers: { "content-type": "application/json", "x-axe-signature": clickSignature },
      payload: click,
    });
    expect(clicked.json().status).toBe("stored");

    process.env.AXE_ADS_API_BASE = "https://ads.example";
    process.env.AXE_ADS_APP_ID = "app_demo_snap_glint";
    process.env.AXE_ADS_SECRET_KEY = "axe_sk_test_demo";
    const originalFetch = globalThis.fetch;
    let authorization = "";
    globalThis.fetch = async (_input, init) => {
      authorization = new Headers(init?.headers).get("authorization") || "";
      return new Response("upstream down", { status: 503 });
    };
    try {
      const ledger = await app.inject({
        url: "/me/earnings?from=2026-12-01&to=2026-12-31",
        headers: { authorization: `Bearer ${creator.token}` },
      });
      expect(ledger.statusCode).toBe(200);
      expect(ledger.json()).toMatchObject({
        enabled: true,
        source: "ledger",
        impressions: 1,
        clicks: 1,
        earningsMicros: "177800",
        publisherShareBps: 7000,
      });
      expect(authorization).toBe("Bearer axe_sk_test_demo");
      expect(JSON.stringify(ledger.json())).not.toContain("axe_sk_");
    } finally {
      globalThis.fetch = originalFetch;
    }

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          publisher_share_bps: 7000,
          from: "2026-12-01",
          to: "2026-12-31",
          apps: [
            {
              app_id: "app_demo_snap_glint",
              currency: "USD",
              impressions: 4,
              clicks: 1,
              earnings_micros: "28000",
              creators: [{ creator_id: creator.user.id, impressions: 4, clicks: 1, earnings_micros: "28000" }],
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    try {
      const live = await app.inject({
        url: "/me/earnings?from=2026-12-01&to=2026-12-31",
        headers: { authorization: `Bearer ${creator.token}` },
      });
      expect(live.json()).toMatchObject({ enabled: true, source: "axe", earningsMicros: "28000", impressions: 4, clicks: 1 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
