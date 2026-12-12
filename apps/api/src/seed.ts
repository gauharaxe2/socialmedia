import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { brand, extractHashtags, foldSearch } from "@snapglint/shared";
import { hashPassword } from "./auth";
import { pool } from "./db";
import { migrate } from "./migrate";
import { storage } from "./storage";

const exec = promisify(execFile);

type Person = {
  handle: string;
  displayName: string;
  bio: string;
  language: "en" | "ur";
  role?: "user" | "admin";
  isPrivate?: boolean;
  hiddenWords?: string[];
  color: string;
};

const people: Person[] = [
  {
    handle: "snapglint",
    displayName: "Snap Glint",
    bio: `The ${brand.name} studio account. Home is chronological. Discover lives in Explore.`,
    language: "en",
    role: "admin",
    color: "#d4af37",
  },
  {
    handle: "aisha.khan",
    displayName: "Aisha Khan",
    bio: "Photographer in Lahore. Blue hour, rooftops, and quiet streets.",
    language: "en",
    color: "#fb7185",
  },
  {
    handle: "omar.rai",
    displayName: "Omar Rai",
    bio: "Brick, shadow, and the geometry of old Karachi.",
    language: "en",
    color: "#38bdf8",
  },
  {
    handle: "leila.eats",
    displayName: "Leila Hassan",
    bio: "Home kitchens, Friday lunches, and too much chai.",
    language: "en",
    color: "#f59e0b",
  },
  {
    handle: "saira.nazm",
    displayName: "سائرہ نظم",
    bio: "شاعری، شام کی روشنی، اور لاہور کی چھتیں۔",
    language: "ur",
    color: "#c084fc",
  },
  {
    handle: "karachi.streets",
    displayName: "کراچی سٹریٹس",
    bio: "شہر کی گلیاں، سمندر، اور رات کے اسٹال۔",
    language: "ur",
    color: "#22d3ee",
  },
  {
    handle: "fatima.lens",
    displayName: "Fatima Shah",
    bio: "Portraits and the long light of winter.",
    language: "en",
    color: "#a3e635",
  },
  {
    handle: "amina.private",
    displayName: "Amina Qureshi",
    bio: "A private notebook.",
    language: "en",
    isPrivate: true,
    color: "#94a3b8",
  },
];

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function poster(input: { c1: string; c2: string; c3: string; kicker: string; title: string; motif: string }) {
  const motifs: Record<string, string> = {
    sun: `<circle cx="760" cy="280" r="170" fill="#d4af37" fill-opacity="0.9"/>`,
    arch: `<path d="M160 1040 V560 H920 V1040" fill="none" stroke="#d4af37" stroke-width="16"/>
           <path d="M250 1040 V680 Q540 340 830 680 V1040" fill="none" stroke="#f8fafc" stroke-width="8" opacity="0.85"/>`,
    wave: `<path d="M0 980 C200 860 320 1080 520 960 C760 820 860 1040 1080 900 V1350 H0 Z" fill="#0f172a" fill-opacity="0.35"/>`,
    steam: `<path d="M540 1040 C500 900 640 860 560 720 C500 600 660 540 560 400" fill="none" stroke="#fef3c7" stroke-width="18" stroke-linecap="round"/>`,
    moon: `<circle cx="760" cy="300" r="150" fill="#e6c86e"/><circle cx="820" cy="260" r="120" fill="#1e293b"/>`,
    grid: Array.from({ length: 9 }, (_, index) => `<line x1="${100 + index * 110}" y1="160" x2="${100 + index * 110}" y2="1080" stroke="#d4af37" stroke-opacity="0.35"/>`).join(""),
  };
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${input.c1}"/>
      <stop offset="55%" stop-color="${input.c2}"/>
      <stop offset="100%" stop-color="${input.c3}"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#g)"/>
  ${motifs[input.motif] || ""}
  <text x="72" y="1160" fill="#f8fafc" font-family="Georgia, serif" font-size="36" letter-spacing="5">${escapeXml(input.kicker.toUpperCase())}</text>
  <text x="72" y="1240" fill="#d4af37" font-family="Georgia, serif" font-size="68">${escapeXml(input.title)}</text>
</svg>`);
}

function avatar(letter: string, color: string) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <rect width="256" height="256" fill="${color}"/>
    <circle cx="128" cy="128" r="108" fill="none" stroke="#0f172a" stroke-width="8"/>
    <text x="128" y="158" text-anchor="middle" font-family="Georgia, serif" font-size="112" fill="#0f172a">${escapeXml(letter)}</text>
  </svg>`);
}

async function makeVideo() {
  const file = path.join(os.tmpdir(), `snapglint-seed-${Date.now()}.mp4`);
  await exec("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x0f172a:s=720x960:d=3",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=392:duration=3",
    "-shortest",
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    file,
  ]);
  const body = await fs.readFile(file);
  await fs.rm(file, { force: true });
  return body;
}

async function main() {
  await migrate();
  const existing = await pool.query(`SELECT count(*)::int AS n FROM users`);
  if (existing.rows[0].n > 0 && process.env.SEED_RESET !== "1") {
    console.log("Database already has users. Run pnpm seed:reset to replace demo content.");
    await pool.end();
    return;
  }
  if (process.env.SEED_RESET === "1") {
    await pool.query("TRUNCATE users CASCADE");
  }

  const passwordHash = await hashPassword("demo1234");
  const ids = new Map<string, string>();

  for (const person of people) {
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO users (handle, email, password_hash, display_name, bio, language, is_private, role, hidden_words, folded_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        person.handle,
        `${person.handle}@snapglint.local`,
        passwordHash,
        person.displayName,
        person.bio,
        person.language,
        person.isPrivate ?? false,
        person.role ?? "user",
        person.handle === "aisha.khan" ? ["spamword"] : [],
        foldSearch(person.displayName),
      ],
    );
    const id = inserted.rows[0].id;
    ids.set(person.handle, id);
    const key = `avatar/${id}.svg`;
    const letter = person.handle[0]?.toUpperCase() ?? "N";
    const stored = await storage.put(key, avatar(letter, person.color), "image/svg+xml");
    await pool.query(`UPDATE users SET avatar_key = $2 WHERE id = $1`, [id, stored.key]);
  }

  const follows: [string, string, "accepted" | "pending"][] = [
    ["aisha.khan", "omar.rai", "accepted"],
    ["aisha.khan", "leila.eats", "accepted"],
    ["aisha.khan", "saira.nazm", "accepted"],
    ["aisha.khan", "karachi.streets", "accepted"],
    ["aisha.khan", "fatima.lens", "accepted"],
    ["aisha.khan", "snapglint", "accepted"],
    ["aisha.khan", "amina.private", "pending"],
    ["saira.nazm", "aisha.khan", "accepted"],
    ["saira.nazm", "fatima.lens", "accepted"],
    ["saira.nazm", "karachi.streets", "accepted"],
    ["omar.rai", "aisha.khan", "accepted"],
    ["omar.rai", "leila.eats", "accepted"],
    ["leila.eats", "aisha.khan", "accepted"],
    ["leila.eats", "omar.rai", "accepted"],
    ["leila.eats", "saira.nazm", "accepted"],
    ["fatima.lens", "saira.nazm", "accepted"],
    ["fatima.lens", "aisha.khan", "accepted"],
    ["karachi.streets", "aisha.khan", "accepted"],
    ["karachi.streets", "saira.nazm", "accepted"],
    ["snapglint", "aisha.khan", "accepted"],
    ["snapglint", "saira.nazm", "accepted"],
    ["snapglint", "omar.rai", "accepted"],
    ["amina.private", "aisha.khan", "pending"],
  ];
  for (const [follower, followee, status] of follows) {
    await pool.query(`INSERT INTO follows (follower_id, followee_id, status) VALUES ($1, $2, $3)`, [
      ids.get(follower),
      ids.get(followee),
      status,
    ]);
  }

  const posts: {
    handle: string;
    caption: string;
    language: "en" | "ur";
    hoursAgo: number;
    frames: { c1: string; c2: string; c3: string; kicker: string; title: string; motif: string }[];
    video?: boolean;
  }[] = [
    {
      handle: "snapglint",
      caption: `Welcome to ${brand.name}. Follow people, and Home stays newest-first. #SnapGlint`,
      language: "en",
      hoursAgo: 30,
      frames: [{ c1: "#0f172a", c2: "#1e293b", c3: "#d4af37", kicker: "Studio", title: "Begin", motif: "sun" }],
    },
    {
      handle: "aisha.khan",
      caption: "Blue hour over Lahore, from a quiet rooftop. #Lahore #لاہور #photography",
      language: "en",
      hoursAgo: 8,
      frames: [{ c1: "#1e3a5f", c2: "#c2410c", c3: "#fbbf24", kicker: "Lahore", title: "Blue hour", motif: "arch" }],
    },
    {
      handle: "aisha.khan",
      caption: "Three frames from the old city walk. #Lahore #streets",
      language: "en",
      hoursAgo: 5,
      frames: [
        { c1: "#7c2d12", c2: "#d4af37", c3: "#fef3c7", kicker: "Old city", title: "Brick", motif: "grid" },
        { c1: "#0f172a", c2: "#334155", c3: "#e6c86e", kicker: "Gate", title: "Shadow", motif: "arch" },
        { c1: "#14532d", c2: "#65a30d", c3: "#fde68a", kicker: "Garden", title: "After rain", motif: "sun" },
      ],
    },
    {
      handle: "omar.rai",
      caption: "A staircase that has outlasted three renovations. #Karachi #architecture",
      language: "en",
      hoursAgo: 20,
      frames: [{ c1: "#0f172a", c2: "#334155", c3: "#94a3b8", kicker: "Karachi", title: "Stair", motif: "grid" }],
    },
    {
      handle: "omar.rai",
      caption: "Concrete and a slice of afternoon. #architecture",
      language: "en",
      hoursAgo: 3,
      frames: [{ c1: "#1c1917", c2: "#78716c", c3: "#d4af37", kicker: "Studio", title: "Afternoon", motif: "arch" }],
    },
    {
      handle: "leila.eats",
      caption: "Friday chai, cardamom, and a window full of winter light. #chai #چائے",
      language: "en",
      hoursAgo: 6,
      frames: [{ c1: "#7c2d12", c2: "#d4af37", c3: "#fef3c7", kicker: "Kitchen", title: "Chai", motif: "steam" }],
    },
    {
      handle: "saira.nazm",
      caption: "لاہور کی شام، بادشاہی مسجد کے سائے میں۔ #لاہور #شاعری",
      language: "ur",
      hoursAgo: 7,
      frames: [{ c1: "#4c1d95", c2: "#0f172a", c3: "#d4af37", kicker: "Lahore", title: "Evening", motif: "moon" }],
    },
    {
      handle: "saira.nazm",
      caption: "چائے اور کتاب — بہترین ساتھی۔ #چائے #لاہور",
      language: "ur",
      hoursAgo: 2,
      frames: [{ c1: "#44403c", c2: "#a16207", c3: "#fef3c7", kicker: "Evening", title: "Pages", motif: "steam" }],
    },
    {
      handle: "karachi.streets",
      caption: "کراچی کی سمندری ہوا آج بھی پرانی کہانیاں سناتی ہے۔ #کراچی #سمندر",
      language: "ur",
      hoursAgo: 9,
      frames: [{ c1: "#0f172a", c2: "#0e7490", c3: "#67e8f9", kicker: "Karachi", title: "Sea wind", motif: "wave" }],
    },
    {
      handle: "karachi.streets",
      caption: "رات کے اسٹال، پیلے بلب، اور بھیڑ۔ #کراچی",
      language: "ur",
      hoursAgo: 1,
      frames: [{ c1: "#4c0519", c2: "#be123c", c3: "#fcd34d", kicker: "Night", title: "Stalls", motif: "sun" }],
    },
    {
      handle: "fatima.lens",
      caption: "Winter portrait light, two frames. #portrait #Lahore",
      language: "en",
      hoursAgo: 12,
      frames: [
        { c1: "#3f3f46", c2: "#a8a29e", c3: "#f5f5f4", kicker: "Portrait", title: "North light", motif: "moon" },
        { c1: "#1e293b", c2: "#d4af37", c3: "#f8fafc", kicker: "Portrait", title: "Gold edge", motif: "sun" },
      ],
    },
  ];

  const postIds = new Map<string, string>();
  for (const post of posts) {
    const authorId = ids.get(post.handle)!;
    const kind = post.frames.length > 1 ? "carousel" : "photo";
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO posts (author_id, kind, caption, folded_caption, language, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - ($6::text || ' hours')::interval) RETURNING id`,
      [authorId, kind, post.caption, foldSearch(post.caption), post.language, String(post.hoursAgo)],
    );
    const postId = inserted.rows[0].id;
    postIds.set(`${post.handle}:${post.hoursAgo}`, postId);
    for (let index = 0; index < post.frames.length; index += 1) {
      const frame = post.frames[index];
      const key = `post/${postId}-${index}.svg`;
      const stored = await storage.put(key, poster(frame), "image/svg+xml");
      await pool.query(
        `INSERT INTO media (owner_id, post_id, kind, storage_key, external_url, content_type, width, height, position, purpose)
         VALUES ($1, $2, 'image', $3, $4, 'image/svg+xml', 1080, 1350, $5, 'post')`,
        [authorId, postId, stored.key, stored.externalUrl, index],
      );
    }
    for (const tag of extractHashtags(post.caption)) {
      const tagRow = await pool.query<{ id: string }>(
        `INSERT INTO hashtags (tag, folded) VALUES ($1, $2)
         ON CONFLICT (tag) DO UPDATE SET folded = EXCLUDED.folded RETURNING id`,
        [tag, foldSearch(tag)],
      );
      await pool.query(`INSERT INTO post_hashtags (post_id, hashtag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
        postId,
        tagRow.rows[0].id,
      ]);
    }
  }

  try {
    const video = await makeVideo();
    const authorId = ids.get("leila.eats")!;
    const caption = "A short kitchen light study. Thirty seconds of winter sun. #chai #video";
    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO posts (author_id, kind, caption, folded_caption, language, created_at)
       VALUES ($1, 'video', $2, $3, 'en', now() - interval '4 hours') RETURNING id`,
      [authorId, caption, foldSearch(caption)],
    );
    const postId = inserted.rows[0].id;
    const key = `post/${postId}.mp4`;
    const stored = await storage.put(key, video, "video/mp4");
    await pool.query(
      `INSERT INTO media (owner_id, post_id, kind, storage_key, external_url, content_type, width, height, duration_ms, position, purpose)
       VALUES ($1, $2, 'video', $3, $4, 'video/mp4', 720, 960, 3000, 0, 'post')`,
      [authorId, postId, stored.key, stored.externalUrl],
    );
    postIds.set("leila.eats:video", postId);
  } catch (error) {
    console.warn("Skipping sample video:", error instanceof Error ? error.message : error);
  }

  const storyPeople = ["aisha.khan", "saira.nazm", "leila.eats", "karachi.streets", "fatima.lens"];
  for (const handle of storyPeople) {
    const authorId = ids.get(handle)!;
    const key = `story/${authorId}.svg`;
    const stored = await storage.put(
      key,
      poster({
        c1: "#0f172a",
        c2: "#d4af37",
        c3: "#f8fafc",
        kicker: "Story",
        title: handle.split(".")[0],
        motif: "moon",
      }),
      "image/svg+xml",
    );
    const media = await pool.query<{ id: string }>(
      `INSERT INTO media (owner_id, kind, storage_key, content_type, width, height, purpose)
       VALUES ($1, 'image', $2, 'image/svg+xml', 1080, 1350, 'story') RETURNING id`,
      [authorId, stored.key],
    );
    await pool.query(
      `INSERT INTO stories (author_id, media_id, expires_at) VALUES ($1, $2, now() + interval '20 hours')`,
      [authorId, media.rows[0].id],
    );
  }

  const expiredAuthor = ids.get("omar.rai")!;
  const expiredKey = `story/${expiredAuthor}-old.svg`;
  const expiredStored = await storage.put(
    expiredKey,
    poster({ c1: "#1e293b", c2: "#334155", c3: "#94a3b8", kicker: "Yesterday", title: "Gone", motif: "arch" }),
    "image/svg+xml",
  );
  const expiredMedia = await pool.query<{ id: string }>(
    `INSERT INTO media (owner_id, kind, storage_key, content_type, width, height, purpose)
     VALUES ($1, 'image', $2, 'image/svg+xml', 1080, 1350, 'story') RETURNING id`,
    [expiredAuthor, expiredStored.key],
  );
  await pool.query(
    `INSERT INTO stories (author_id, media_id, expires_at, created_at)
     VALUES ($1, $2, now() - interval '2 hours', now() - interval '26 hours')`,
    [expiredAuthor, expiredMedia.rows[0].id],
  );

  const aisha = ids.get("aisha.khan")!;
  const omar = ids.get("omar.rai")!;
  const saira = ids.get("saira.nazm")!;
  const leila = ids.get("leila.eats")!;
  const amina = ids.get("amina.private")!;
  const blueHour = postIds.get("aisha.khan:8")!;
  const chai = postIds.get("leila.eats:6")!;
  const nazm = postIds.get("saira.nazm:7")!;

  await pool.query(`INSERT INTO likes (post_id, user_id) VALUES ($1, $2), ($1, $3), ($4, $5)`, [
    blueHour,
    omar,
    saira,
    nazm,
    aisha,
  ]);
  await pool.query(`UPDATE posts SET like_count = 2 WHERE id = $1`, [blueHour]);
  await pool.query(`UPDATE posts SET like_count = 1 WHERE id = $1`, [nazm]);
  await pool.query(`INSERT INTO saves (post_id, user_id) VALUES ($1, $2)`, [nazm, aisha]);
  await pool.query(`UPDATE posts SET save_count = 1 WHERE id = $1`, [nazm]);
  await pool.query(`INSERT INTO comments (post_id, author_id, body) VALUES ($1, $2, $3), ($1, $4, $5)`, [
    blueHour,
    saira,
    "یہ روشنی بالکل شام کی شاعری ہے۔",
    omar,
    "That arch is doing all the work.",
  ]);
  await pool.query(`UPDATE posts SET comment_count = 2 WHERE id = $1`, [blueHour]);

  await pool.query(
    `INSERT INTO notifications (recipient_id, actor_id, kind, ref_id, preview) VALUES
      ($1, $2, 'like', $3, null),
      ($1, $4, 'comment', $3, $5),
      ($1, $6, 'follow', $1, null),
      ($1, $7, 'follow_request', $1, null)`,
    [aisha, omar, blueHour, saira, "یہ روشنی بالکل شام کی شاعری ہے۔", leila, amina],
  );

  const conversation = await pool.query<{ id: string }>(
    `INSERT INTO conversations (pending, requested_by) VALUES (false, null) RETURNING id`,
  );
  const conversationId = conversation.rows[0].id;
  await pool.query(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)`, [
    conversationId,
    aisha,
    saira,
  ]);
  await pool.query(
    `INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES
      ($1, $2, 'Did you shoot the blue hour from your roof?', now() - interval '3 hours'),
      ($1, $3, 'ہاں، پانچ منٹ کی خاموشی ملی تو شٹر دبا دیا۔', now() - interval '2 hours'),
      ($1, $2, 'Send me the arch frame when you can.', now() - interval '90 minutes')`,
    [conversationId, aisha, saira],
  );
  await pool.query(`UPDATE conversations SET updated_at = now() - interval '90 minutes' WHERE id = $1`, [conversationId]);
  await pool.query(
    `INSERT INTO notifications (recipient_id, actor_id, kind, ref_id, preview, created_at)
     VALUES ($1, $2, 'dm', $3, 'Send me the arch frame when you can.', now() - interval '90 minutes')`,
    [saira, aisha, conversationId],
  );

  const requestThread = await pool.query<{ id: string }>(
    `INSERT INTO conversations (pending, requested_by, updated_at) VALUES (true, $1, now() - interval '40 minutes') RETURNING id`,
    [leila],
  );
  await pool.query(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)`, [
    requestThread.rows[0].id,
    leila,
    amina,
  ]);
  await pool.query(`INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)`, [
    requestThread.rows[0].id,
    leila,
    "Loved the notebook idea. May I send a recipe?",
  ]);

  await pool.query(
    `INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
     VALUES ($1, 'post', $2, 'spam', 'Demo report so the moderation queue is not empty. The post itself is fine.')`,
    [omar, chai],
  );
  await pool.query(`UPDATE posts SET report_count = 1 WHERE id = $1`, [chai]);

  console.log(`Seeded ${brand.name}.`);
  console.log("Demo password for every account: demo1234");
  console.log("Admin: snapglint@snapglint.local  (handle snapglint)");
  console.log("Try:   aisha.khan@snapglint.local");
  console.log("Urdu:  saira.nazm@snapglint.local");
  await pool.end();
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
