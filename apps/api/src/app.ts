import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import {
  adsConfig,
  brand,
  commentSchema,
  createPostSchema,
  decodeCursor,
  encodeCursor,
  extractHashtags,
  foldSearch,
  loginSchema,
  moderateSchema,
  openConversationSchema,
  reportSchema,
  signupSchema,
  updateProfileSchema,
  withAdPolicy,
  type Comment,
  type Conversation,
  type DirectMessage,
  type Lang,
  type MediaAsset,
  type StoryItem,
} from "@snapglint/shared";
import crypto from "node:crypto";
import path from "node:path";
import Fastify, { type FastifyRequest } from "fastify";
import { hashPassword, readToken, revokeToken, signToken, verifyPassword } from "./auth";
import { cache, rateLimit } from "./cache";
import { one, pool, q, tx } from "./db";
import { ApiError, parseBody } from "./errors";
import { adsMeta, buildFeed, fanoutPost, invalidateFeed, rankedExplore, storyRings } from "./feed";
import { creatorEarnings, storeAxeEvent } from "./axe-ads";
import { readAxeServerConfig, reviewWebhook } from "./axe-config";
import { verifyMediaSignature, signedMediaUrl } from "./media-url";
import { registerOauth } from "./oauth";
import { cardFor, connectedProviderIds, hydratePosts, iso, relationship, toAuthUser, toPublicUser } from "./present";
import { isSpam } from "./spam";
import { mimeFromName, storage } from "./storage";
import type { MediaRow, PostRow, UserRow } from "./types";

declare module "fastify" {
  interface FastifyRequest {
    user: UserRow | null;
    rawBody?: string;
  }
}

function imageSize(buf: Buffer, contentType: string) {
  if (contentType === "image/png" && buf.length >= 24 && buf.toString("ascii", 1, 4) === "PNG") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (contentType.includes("svg")) {
    const text = buf.toString("utf8");
    const width = /width="(\d+)/.exec(text);
    const height = /height="(\d+)/.exec(text);
    return { width: width ? Number(width[1]) : null, height: height ? Number(height[1]) : null };
  }
  return { width: null, height: null };
}

async function limit(key: string, max: number, windowSec: number) {
  const allowed = await rateLimit(key, max, windowSec);
  if (!allowed) throw new ApiError(429, "RATE_LIMITED", "Too many requests. Try again shortly.");
}

function requireUser(request: FastifyRequest) {
  if (!request.user) throw new ApiError(401, "UNAUTHORIZED", "Log in required");
  if (request.user.banned) throw new ApiError(403, "FORBIDDEN", "This account is suspended");
  return request.user;
}

function requireAdmin(request: FastifyRequest) {
  const user = requireUser(request);
  if (user.role !== "admin") throw new ApiError(403, "FORBIDDEN", "Moderator access required");
  return user;
}

async function userByHandle(handle: string) {
  return one<UserRow>(`SELECT * FROM users WHERE lower(handle) = lower($1)`, [handle]);
}

async function blockedEither(a: string, b: string) {
  const rows = await q(
    `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1`,
    [a, b],
  );
  return rows.length > 0;
}

async function notify(recipientId: string, actorId: string, kind: string, refId: string | null, preview: string | null) {
  if (recipientId === actorId) return;
  await pool.query(
    `INSERT INTO notifications (recipient_id, actor_id, kind, ref_id, preview) VALUES ($1, $2, $3, $4, $5)`,
    [recipientId, actorId, kind, refId, preview],
  );
}

async function authResponse(user: UserRow) {
  const profile = await toPublicUser(user, user.id);
  const token = await signToken(user.id, user.role);
  const connected = await connectedProviderIds(user.id);
  return { token, user: toAuthUser(user, profile, connected) };
}

function mediaAsset(row: MediaRow): MediaAsset {
  return {
    id: row.id,
    kind: row.kind,
    url: signedMediaUrl(row.storage_key, row.external_url),
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    position: row.position,
  };
}

async function saveUpload(user: UserRow, file: { body: Buffer; contentType: string; filename: string }, purpose: string) {
  const ext = path.extname(file.filename) || (file.contentType.startsWith("video/") ? ".mp4" : ".bin");
  const key = `${purpose}/${crypto.randomUUID()}${ext.toLowerCase()}`;
  const stored = await storage.put(key, file.body, file.contentType);
  const size = imageSize(file.body, file.contentType);
  const kind = file.contentType.startsWith("video/") ? "video" : "image";
  const row = await one<MediaRow>(
    `INSERT INTO media (owner_id, kind, storage_key, external_url, content_type, width, height, purpose)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [user.id, kind, stored.key, stored.externalUrl, file.contentType, size.width, size.height, purpose],
  );
  if (!row) throw new ApiError(500, "INTERNAL", "Could not store media");
  return row;
}

async function readFile(request: FastifyRequest) {
  const file = await request.file();
  if (!file) throw new ApiError(400, "VALIDATION", "Choose a photo or video");
  const body = await file.toBuffer();
  const contentType = file.mimetype || mimeFromName(file.filename);
  if (!contentType.startsWith("image/") && !contentType.startsWith("video/")) {
    throw new ApiError(400, "VALIDATION", "Upload a photo or video");
  }
  if (body.length > 32 * 1024 * 1024) throw new ApiError(400, "VALIDATION", "File is too large");
  return { file, body, contentType, filename: file.filename || "upload" };
}

async function loadPost(id: string) {
  const post = await one<PostRow>(`SELECT * FROM posts WHERE id = $1`, [id]);
  if (!post) throw new ApiError(404, "NOT_FOUND", "Post not found");
  return post;
}

async function canView(post: PostRow, viewer: UserRow | null) {
  if (post.moderation_status === "removed") throw new ApiError(404, "NOT_FOUND", "Post not found");
  if (post.moderation_status === "held" && viewer?.id !== post.author_id && viewer?.role !== "admin") {
    throw new ApiError(404, "NOT_FOUND", "Post not found");
  }
  const author = await one<UserRow>(`SELECT * FROM users WHERE id = $1`, [post.author_id]);
  if (!author || author.banned) throw new ApiError(404, "NOT_FOUND", "Post not found");
  if (viewer && (await blockedEither(viewer.id, author.id))) throw new ApiError(404, "NOT_FOUND", "Post not found");
  const allowedPrivate =
    !author.is_private ||
    viewer?.id === author.id ||
    viewer?.role === "admin" ||
    (viewer &&
      (await one(
        `SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2 AND status = 'accepted'`,
        [viewer.id, author.id],
      )));
  if (!allowedPrivate) throw new ApiError(404, "NOT_FOUND", "Post not found");
  return author;
}

async function presentPost(post: PostRow, viewerId: string | null) {
  const [card] = await hydratePosts([post], viewerId);
  if (!card) throw new ApiError(404, "NOT_FOUND", "Post not found");
  return card;
}

async function purgeExpiredStories() {
  const expired = await q<{ media_id: string }>(`DELETE FROM stories WHERE expires_at <= now() RETURNING media_id`);
  for (const row of expired) {
    const media = await one<MediaRow>(`DELETE FROM media WHERE id = $1 RETURNING *`, [row.media_id]);
    if (media) await storage.delete(media.storage_key).catch(() => undefined);
  }
}

function hiddenComment(body: string, words: string[]) {
  const folded = foldSearch(body);
  return words.some((word) => word && folded.includes(foldSearch(word)));
}

async function conversationFor(userId: string, otherId: string) {
  return one<{ id: string; pending: boolean; requested_by: string | null; updated_at: Date }>(
    `SELECT c.* FROM conversations c
     JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = $1
     JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = $2
     LIMIT 1`,
    [userId, otherId],
  );
}

async function toConversation(conversationId: string, viewerId: string): Promise<Conversation> {
  const conversation = await one<{ id: string; pending: boolean; requested_by: string | null; updated_at: Date }>(
    `SELECT * FROM conversations WHERE id = $1`,
    [conversationId],
  );
  if (!conversation) throw new ApiError(404, "NOT_FOUND", "Conversation not found");
  const member = await one(`SELECT 1 FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2`, [
    conversationId,
    viewerId,
  ]);
  if (!member) throw new ApiError(403, "FORBIDDEN", "Not a participant");
  const other = await one<UserRow>(
    `SELECT u.* FROM users u
     JOIN conversation_participants p ON p.user_id = u.id
     WHERE p.conversation_id = $1 AND u.id <> $2`,
    [conversationId, viewerId],
  );
  if (!other) throw new ApiError(404, "NOT_FOUND", "Conversation not found");
  const last = await one<{ body: string | null; media_key: string | null; external_url: string | null; created_at: Date; sender_id: string }>(
    `SELECT body, media_key, external_url, created_at, sender_id FROM messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [conversationId],
  );
  const read = await one<{ last_read_at: Date | null }>(
    `SELECT last_read_at FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, viewerId],
  );
  const unread = Boolean(last && last.sender_id !== viewerId && (!read?.last_read_at || last.created_at > read.last_read_at));
  return {
    id: conversation.id,
    pending: conversation.pending,
    requestedBy: conversation.requested_by,
    updatedAt: iso(conversation.updated_at),
    other: cardFor(other),
    lastMessage: last
      ? {
          body: last.body,
          mediaUrl: last.media_key ? signedMediaUrl(last.media_key, last.external_url) : null,
          createdAt: iso(last.created_at),
          senderId: last.sender_id,
        }
      : null,
    unread,
  };
}

export async function buildApp(options?: { logger?: boolean }) {
  const app = Fastify({ logger: options?.logger ?? false });
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
    const raw = typeof body === "string" ? body : "";
    request.rawBody = raw;
    if (!raw) {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(raw) as unknown);
    } catch {
      const error = new Error("Invalid JSON") as Error & { statusCode?: number };
      error.statusCode = 400;
      done(error, undefined);
    }
  });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(multipart, { limits: { fileSize: 32 * 1024 * 1024, files: 1 } });

  app.addHook("onRequest", async (request) => {
    request.user = null;
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return;
    const claims = await readToken(header.slice(7));
    if (!claims) return;
    const user = await one<UserRow>(`SELECT * FROM users WHERE id = $1`, [claims.sub]);
    if (!user || user.banned) return;
    request.user = user;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.status).send({ error: { code: error.code, message: error.message } });
    }
    const err = error as { statusCode?: number; code?: string; message?: string };
    if (err.code === "23505") {
      return reply.status(409).send({ error: { code: "CONFLICT", message: "That email or handle is already in use" } });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.status(err.statusCode).send({ error: { code: "BAD_REQUEST", message: err.message || "Bad request" } });
    }
    request.log.error(error);
    return reply.status(500).send({ error: { code: "INTERNAL", message: "Something went wrong" } });
  });

  app.get("/health", async () => ({
    ok: true,
    brand: brand.name,
    redis: await cache.ready(),
    adsEnabled: readAxeServerConfig().enabled,
  }));

  app.get("/meta", async () => ({
    brand: brand.name,
    languages: ["en", "ur"] as Lang[],
    ads: await adsMeta(),
  }));

  app.get("/media/files/*", async (request, reply) => {
    const key = (request.params as { "*": string })["*"];
    const query = request.query as { exp?: string; sig?: string };
    if (!verifyMediaSignature(key, query.exp, query.sig)) {
      return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Media link expired" } });
    }
    const file = await storage.read(key);
    if (!file) return reply.status(404).send({ error: { code: "NOT_FOUND", message: "File not found" } });
    return reply
      .header("Content-Type", file.contentType)
      .header("Cache-Control", "private, max-age=3600")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .send(file.body);
  });

  app.post("/auth/signup", async (request) => {
    await limit(`signup:${request.ip}`, 20, 600);
    const body = parseBody(signupSchema, request.body);
    const passwordHash = await hashPassword(body.password);
    const user = await one<UserRow>(
      `INSERT INTO users (handle, email, password_hash, display_name, language, folded_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        body.handle,
        body.email.toLowerCase(),
        passwordHash,
        body.displayName,
        body.language ?? "en",
        foldSearch(body.displayName),
      ],
    );
    if (!user) throw new ApiError(500, "INTERNAL", "Could not create account");
    return authResponse(user);
  });

  app.post("/auth/login", async (request) => {
    await limit(`login:${request.ip}`, 30, 600);
    const body = parseBody(loginSchema, request.body);
    const user = await one<UserRow>(`SELECT * FROM users WHERE lower(email) = lower($1)`, [body.email]);
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "Email or password is incorrect");
    if (!user.password_set) {
      throw new ApiError(401, "UNAUTHORIZED", "This account uses Google, Meta, X, or Microsoft sign-in");
    }
    if (!(await verifyPassword(body.password, user.password_hash))) {
      throw new ApiError(401, "UNAUTHORIZED", "Email or password is incorrect");
    }
    if (user.banned) throw new ApiError(403, "FORBIDDEN", "This account is suspended");
    return authResponse(user);
  });

  app.post("/auth/logout", async (request, reply) => {
    const header = request.headers.authorization;
    if (header?.startsWith("Bearer ")) await revokeToken(header.slice(7));
    return reply.status(204).send();
  });

  app.get("/auth/me", async (request) => {
    const user = requireUser(request);
    const profile = await toPublicUser(user, user.id);
    return toAuthUser(user, profile, await connectedProviderIds(user.id));
  });

  app.patch("/me", async (request) => {
    const user = requireUser(request);
    const body = parseBody(updateProfileSchema, request.body);
    const updated = await one<UserRow>(
      `UPDATE users SET
         display_name = COALESCE($2, display_name),
         bio = COALESCE($3, bio),
         language = COALESCE($4, language),
         is_private = COALESCE($5, is_private),
         hidden_words = COALESCE($6, hidden_words),
         folded_name = COALESCE($7, folded_name)
       WHERE id = $1 RETURNING *`,
      [
        user.id,
        body.displayName ?? null,
        body.bio ?? null,
        body.language ?? null,
        body.isPrivate ?? null,
        body.hiddenWords ?? null,
        body.displayName ? foldSearch(body.displayName) : null,
      ],
    );
    if (!updated) throw new ApiError(404, "NOT_FOUND", "Account not found");
    return toAuthUser(updated, await toPublicUser(updated, updated.id), await connectedProviderIds(updated.id));
  });

  app.post("/me/avatar", async (request) => {
    const user = requireUser(request);
    const upload = await readFile(request);
    if (!upload.contentType.startsWith("image/")) throw new ApiError(400, "VALIDATION", "Avatar must be an image");
    const media = await saveUpload(user, upload, "avatar");
    const updated = await one<UserRow>(`UPDATE users SET avatar_key = $2 WHERE id = $1 RETURNING *`, [
      user.id,
      media.storage_key,
    ]);
    if (!updated) throw new ApiError(404, "NOT_FOUND", "Account not found");
    return toAuthUser(updated, await toPublicUser(updated, updated.id), await connectedProviderIds(updated.id));
  });

  app.delete("/me", async (request, reply) => {
    const user = requireUser(request);
    const media = await q<{ storage_key: string }>(`SELECT storage_key FROM media WHERE owner_id = $1`, [user.id]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    await Promise.all(media.map((item) => storage.delete(item.storage_key).catch(() => undefined)));
    return reply.status(204).send();
  });

  app.get("/me/export", async (request) => {
    const user = requireUser(request);
    const [posts, comments, messages] = await Promise.all([
      q(`SELECT id, caption, kind, created_at FROM posts WHERE author_id = $1 ORDER BY created_at`, [user.id]),
      q(`SELECT id, post_id, body, created_at FROM comments WHERE author_id = $1 ORDER BY created_at`, [user.id]),
      q(`SELECT id, conversation_id, body, created_at FROM messages WHERE sender_id = $1 ORDER BY created_at`, [user.id]),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      brand: brand.name,
      profile: {
        handle: user.handle,
        email: user.email,
        displayName: user.display_name,
        bio: user.bio,
        language: user.language,
      },
      posts,
      comments,
      messages,
    };
  });

  app.get("/me/saved", async (request) => {
    const user = requireUser(request);
    const rows = await q<PostRow>(
      `SELECT p.* FROM posts p JOIN saves s ON s.post_id = p.id
       WHERE s.user_id = $1 AND p.moderation_status = 'approved'
       ORDER BY s.created_at DESC LIMIT 60`,
      [user.id],
    );
    return { posts: await hydratePosts(rows, user.id) };
  });

  app.get("/me/follow-requests", async (request) => {
    const user = requireUser(request);
    const rows = await q<UserRow & { created_at: Date }>(
      `SELECT u.*, f.created_at FROM follows f JOIN users u ON u.id = f.follower_id
       WHERE f.followee_id = $1 AND f.status = 'pending' ORDER BY f.created_at DESC`,
      [user.id],
    );
    return { requests: rows.map((row) => ({ user: cardFor(row), createdAt: iso(row.created_at) })) };
  });

  app.post("/me/follow-requests/:handle/accept", async (request, reply) => {
    const user = requireUser(request);
    const handle = (request.params as { handle: string }).handle;
    const follower = await userByHandle(handle);
    if (!follower) throw new ApiError(404, "NOT_FOUND", "Account not found");
    const updated = await pool.query(
      `UPDATE follows SET status = 'accepted' WHERE follower_id = $1 AND followee_id = $2 AND status = 'pending'`,
      [follower.id, user.id],
    );
    if (!updated.rowCount) throw new ApiError(404, "NOT_FOUND", "No pending request");
    await invalidateFeed(follower.id);
    return reply.status(204).send();
  });

  app.post("/me/follow-requests/:handle/decline", async (request, reply) => {
    const user = requireUser(request);
    const handle = (request.params as { handle: string }).handle;
    const follower = await userByHandle(handle);
    if (!follower) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(`DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2 AND status = 'pending'`, [
      follower.id,
      user.id,
    ]);
    return reply.status(204).send();
  });

  app.get("/feed", async (request) => {
    const user = requireUser(request);
    await purgeExpiredStories();
    const cursor = decodeCursor((request.query as { cursor?: string }).cursor);
    const parsed =
      cursor && typeof cursor.at === "string" && typeof cursor.id === "string"
        ? { at: cursor.at, id: cursor.id }
        : null;
    const feed = await buildFeed(user, parsed, 10);
    return {
      ...feed,
      nextCursor: feed.nextCursor ? encodeCursor(feed.nextCursor) : null,
    };
  });

  app.get("/explore", async (request) => {
    const cursor = decodeCursor((request.query as { cursor?: string }).cursor);
    const offset = cursor && typeof cursor.i === "number" ? cursor.i : 0;
    const ranked = await rankedExplore(request.user, 12, offset);
    const posts = await hydratePosts(ranked.rows, request.user?.id ?? null);
    return {
      items: withAdItems(posts),
      nextCursor: ranked.nextOffset === null ? null : encodeCursor({ i: ranked.nextOffset }),
      ads: await adsMeta(),
    };
  });

  app.get("/search", async (request) => {
    const raw = ((request.query as { q?: string }).q || "").trim();
    if (!raw) return { users: [], hashtags: [], posts: [] };
    const tagQuery = raw.startsWith("#");
    const term = raw.replace(/^#/, "");
    const folded = foldSearch(term);
    const like = `%${term}%`;
    const foldedLike = `%${folded}%`;
    const viewerId = request.user?.id ?? null;
    const users = tagQuery
      ? []
      : await q<UserRow>(
          `SELECT * FROM users
           WHERE banned = false AND (
             handle ILIKE $1 OR display_name ILIKE $1 OR folded_name ILIKE $2 OR handle ILIKE $2
           )
           ORDER BY handle LIMIT 20`,
          [like, foldedLike],
        );
    const hashtags = await q<{ tag: string; count: number }>(
      `SELECT h.tag, count(ph.post_id)::int AS count
       FROM hashtags h
       LEFT JOIN post_hashtags ph ON ph.hashtag_id = h.id
       WHERE h.tag ILIKE $1 OR h.folded ILIKE $2 OR h.tag = $3 OR h.folded = $4
       GROUP BY h.id
       ORDER BY count DESC, h.tag ASC
       LIMIT 20`,
      [like, foldedLike, term.toLowerCase(), folded],
    );
    const posts = await q<PostRow>(
      `SELECT DISTINCT p.* FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN post_hashtags ph ON ph.post_id = p.id
       LEFT JOIN hashtags h ON h.id = ph.hashtag_id
       WHERE p.moderation_status = 'approved'
         AND p.visibility = 'public'
         AND u.banned = false
         AND (u.is_private = false OR u.id = $5 OR EXISTS (
           SELECT 1 FROM follows f WHERE f.follower_id = $5 AND f.followee_id = u.id AND f.status = 'accepted'
         ))
         AND (
           p.caption ILIKE $1 OR p.folded_caption ILIKE $2 OR h.tag = $3 OR h.folded = $4
         )
       ORDER BY p.created_at DESC
       LIMIT 24`,
      [like, foldedLike, term.toLowerCase(), folded, viewerId],
    );
    return {
      users: users.map(cardFor),
      hashtags,
      posts: await hydratePosts(posts, viewerId),
    };
  });

  app.get("/users/:handle", async (request) => {
    const handle = (request.params as { handle: string }).handle;
    const user = await userByHandle(handle);
    if (!user || user.banned) throw new ApiError(404, "NOT_FOUND", "Account not found");
    return toPublicUser(user, request.user?.id ?? null);
  });

  app.get("/users/:handle/posts", async (request) => {
    const handle = (request.params as { handle: string }).handle;
    const user = await userByHandle(handle);
    if (!user || user.banned) throw new ApiError(404, "NOT_FOUND", "Account not found");
    const profile = await toPublicUser(user, request.user?.id ?? null);
    if (profile.postsHidden) return { posts: [] };
    const rows = await q<PostRow>(
      `SELECT * FROM posts WHERE author_id = $1 AND moderation_status = 'approved' ORDER BY created_at DESC LIMIT 60`,
      [user.id],
    );
    return { posts: await hydratePosts(rows, request.user?.id ?? null) };
  });

  app.post("/users/:handle/follow", async (request) => {
    const user = requireUser(request);
    await limit(`follow:${user.id}`, 60, 3600);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target || target.banned) throw new ApiError(404, "NOT_FOUND", "Account not found");
    if (target.id === user.id) throw new ApiError(400, "VALIDATION", "You cannot follow yourself");
    if (await blockedEither(user.id, target.id)) throw new ApiError(403, "FORBIDDEN", "This account is unavailable");
    const status = target.is_private ? "pending" : "accepted";
    const existing = await one<{ status: string }>(
      `SELECT status FROM follows WHERE follower_id = $1 AND followee_id = $2`,
      [user.id, target.id],
    );
    if (!existing) {
      await pool.query(`INSERT INTO follows (follower_id, followee_id, status) VALUES ($1, $2, $3)`, [
        user.id,
        target.id,
        status,
      ]);
      await notify(target.id, user.id, status === "pending" ? "follow_request" : "follow", target.id, null);
      if (status === "accepted") await invalidateFeed(user.id);
    }
    return toPublicUser(target, user.id);
  });

  app.delete("/users/:handle/follow", async (request) => {
    const user = requireUser(request);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(`DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2`, [user.id, target.id]);
    await invalidateFeed(user.id);
    return toPublicUser(target, user.id);
  });

  app.post("/users/:handle/block", async (request) => {
    const user = requireUser(request);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target || target.id === user.id) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(
      `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [user.id, target.id],
    );
    await pool.query(
      `DELETE FROM follows WHERE (follower_id = $1 AND followee_id = $2) OR (follower_id = $2 AND followee_id = $1)`,
      [user.id, target.id],
    );
    await invalidateFeed(user.id);
    await invalidateFeed(target.id);
    return toPublicUser(target, user.id);
  });

  app.delete("/users/:handle/block", async (request) => {
    const user = requireUser(request);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(`DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2`, [user.id, target.id]);
    return toPublicUser(target, user.id);
  });

  app.post("/users/:handle/mute", async (request) => {
    const user = requireUser(request);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target || target.id === user.id) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(`INSERT INTO mutes (muter_id, muted_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
      user.id,
      target.id,
    ]);
    await invalidateFeed(user.id);
    return toPublicUser(target, user.id);
  });

  app.delete("/users/:handle/mute", async (request) => {
    const user = requireUser(request);
    const target = await userByHandle((request.params as { handle: string }).handle);
    if (!target) throw new ApiError(404, "NOT_FOUND", "Account not found");
    await pool.query(`DELETE FROM mutes WHERE muter_id = $1 AND muted_id = $2`, [user.id, target.id]);
    await invalidateFeed(user.id);
    return toPublicUser(target, user.id);
  });

  app.post("/media", async (request) => {
    const user = requireUser(request);
    await limit(`upload:${user.id}`, 40, 3600);
    const upload = await readFile(request);
    const media = await saveUpload(user, upload, "upload");
    return mediaAsset(media);
  });

  app.post("/posts", async (request, reply) => {
    const user = requireUser(request);
    await limit(`post:${user.id}`, 30, 3600);
    const body = parseBody(createPostSchema, request.body ?? {});
    const media = await q<MediaRow>(
      `SELECT * FROM media WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND purpose = 'upload' AND post_id IS NULL`,
      [body.mediaIds, user.id],
    );
    if (media.length !== body.mediaIds.length) throw new ApiError(400, "VALIDATION", "Media is missing or already used");
    const ordered = body.mediaIds.map((id) => media.find((item) => item.id === id)!);
    const videos = ordered.filter((item) => item.kind === "video");
    const images = ordered.filter((item) => item.kind === "image");
    let kind: "photo" | "carousel" | "video";
    if (videos.length === 1 && images.length === 0) kind = "video";
    else if (videos.length === 0 && images.length === 1) kind = "photo";
    else if (videos.length === 0 && images.length > 1) kind = "carousel";
    else throw new ApiError(400, "VALIDATION", "Use one video, one photo, or up to 10 photos");
    const status = isSpam(body.caption) ? "held" : "approved";
    const language = body.language ?? user.language;
    const post = await tx(async (client) => {
      const inserted = await client.query<PostRow>(
        `INSERT INTO posts (author_id, kind, caption, folded_caption, language, moderation_status)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [user.id, kind, body.caption, foldSearch(body.caption), language, status],
      );
      const created = inserted.rows[0];
      for (let index = 0; index < ordered.length; index += 1) {
        await client.query(`UPDATE media SET post_id = $1, purpose = 'post', position = $2 WHERE id = $3`, [
          created.id,
          index,
          ordered[index].id,
        ]);
      }
      for (const tag of extractHashtags(body.caption)) {
        const tagRow = await client.query<{ id: string }>(
          `INSERT INTO hashtags (tag, folded) VALUES ($1, $2)
           ON CONFLICT (tag) DO UPDATE SET folded = EXCLUDED.folded
           RETURNING id`,
          [tag, foldSearch(tag)],
        );
        await client.query(
          `INSERT INTO post_hashtags (post_id, hashtag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [created.id, tagRow.rows[0].id],
        );
      }
      return created;
    });
    if (status === "approved") await fanoutPost(user.id, post.id);
    reply.status(201);
    return presentPost(post, user.id);
  });

  app.get("/posts/:id", async (request) => {
    const post = await loadPost((request.params as { id: string }).id);
    await canView(post, request.user);
    await pool.query(`UPDATE posts SET view_count = view_count + 1 WHERE id = $1`, [post.id]);
    post.view_count += 1;
    return presentPost(post, request.user?.id ?? null);
  });

  app.delete("/posts/:id", async (request, reply) => {
    const user = requireUser(request);
    const post = await loadPost((request.params as { id: string }).id);
    if (post.author_id !== user.id && user.role !== "admin") throw new ApiError(403, "FORBIDDEN", "You cannot delete this post");
    const media = await q<{ storage_key: string }>(`SELECT storage_key FROM media WHERE post_id = $1`, [post.id]);
    await pool.query(`DELETE FROM posts WHERE id = $1`, [post.id]);
    await Promise.all(media.map((item) => storage.delete(item.storage_key).catch(() => undefined)));
    return reply.status(204).send();
  });

  app.post("/posts/:id/like", async (request) => toggleLike(request, true));
  app.delete("/posts/:id/like", async (request) => toggleLike(request, false));
  app.post("/posts/:id/save", async (request) => toggleSave(request, true));
  app.delete("/posts/:id/save", async (request) => toggleSave(request, false));

  async function toggleLike(request: FastifyRequest, on: boolean) {
    const user = requireUser(request);
    const post = await loadPost((request.params as { id: string }).id);
    await canView(post, user);
    if (on) {
      const inserted = await pool.query(
        `INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [post.id, user.id],
      );
      if (inserted.rowCount) {
        await pool.query(`UPDATE posts SET like_count = like_count + 1 WHERE id = $1`, [post.id]);
        post.like_count += 1;
        await notify(post.author_id, user.id, "like", post.id, null);
      }
    } else {
      const removed = await pool.query(`DELETE FROM likes WHERE post_id = $1 AND user_id = $2`, [post.id, user.id]);
      if (removed.rowCount) {
        await pool.query(`UPDATE posts SET like_count = GREATEST(like_count - 1, 0) WHERE id = $1`, [post.id]);
        post.like_count = Math.max(0, post.like_count - 1);
      }
    }
    return presentPost(post, user.id);
  }

  async function toggleSave(request: FastifyRequest, on: boolean) {
    const user = requireUser(request);
    const post = await loadPost((request.params as { id: string }).id);
    await canView(post, user);
    if (on) {
      const inserted = await pool.query(
        `INSERT INTO saves (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [post.id, user.id],
      );
      if (inserted.rowCount) {
        await pool.query(`UPDATE posts SET save_count = save_count + 1 WHERE id = $1`, [post.id]);
        post.save_count += 1;
      }
    } else {
      const removed = await pool.query(`DELETE FROM saves WHERE post_id = $1 AND user_id = $2`, [post.id, user.id]);
      if (removed.rowCount) {
        await pool.query(`UPDATE posts SET save_count = GREATEST(save_count - 1, 0) WHERE id = $1`, [post.id]);
        post.save_count = Math.max(0, post.save_count - 1);
      }
    }
    return presentPost(post, user.id);
  }

  app.get("/posts/:id/comments", async (request) => {
    const user = request.user;
    const post = await loadPost((request.params as { id: string }).id);
    await canView(post, user);
    const rows = await q<{
      id: string;
      body: string;
      created_at: Date;
      parent_id: string | null;
      author_id: string;
      handle: string;
      display_name: string;
      avatar_key: string | null;
      is_private: boolean;
    }>(
      `SELECT c.id, c.body, c.created_at, c.parent_id, c.author_id,
              u.handle, u.display_name, u.avatar_key, u.is_private
       FROM comments c JOIN users u ON u.id = c.author_id
       WHERE c.post_id = $1 AND u.banned = false
       ORDER BY c.created_at ASC LIMIT 200`,
      [post.id],
    );
    const words = user?.hidden_words ?? [];
    const comments: Comment[] = [];
    for (const row of rows) {
      if (hiddenComment(row.body, words)) continue;
      if (user && (await blockedEither(user.id, row.author_id))) continue;
      comments.push({
        id: row.id,
        body: row.body,
        createdAt: iso(row.created_at),
        parentId: row.parent_id,
        author: {
          id: row.author_id,
          handle: row.handle,
          displayName: row.display_name,
          avatarUrl: row.avatar_key ? signedMediaUrl(row.avatar_key, null) : null,
          isPrivate: row.is_private,
        },
      });
    }
    return { comments };
  });

  app.post("/posts/:id/comments", async (request, reply) => {
    const user = requireUser(request);
    await limit(`comment:${user.id}`, 40, 600);
    const post = await loadPost((request.params as { id: string }).id);
    await canView(post, user);
    const body = parseBody(commentSchema, request.body);
    if (isSpam(body.body)) throw new ApiError(400, "VALIDATION", "That comment looks like spam");
    if (body.parentId) {
      const parent = await one(`SELECT id FROM comments WHERE id = $1 AND post_id = $2`, [body.parentId, post.id]);
      if (!parent) throw new ApiError(400, "VALIDATION", "Reply target was not found");
    }
    const comment = await one<{ id: string; created_at: Date }>(
      `INSERT INTO comments (post_id, author_id, parent_id, body) VALUES ($1, $2, $3, $4) RETURNING id, created_at`,
      [post.id, user.id, body.parentId ?? null, body.body],
    );
    await pool.query(`UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1`, [post.id]);
    await notify(post.author_id, user.id, "comment", post.id, body.body.slice(0, 140));
    reply.status(201);
    return {
      id: comment!.id,
      body: body.body,
      createdAt: iso(comment!.created_at),
      parentId: body.parentId ?? null,
      author: cardFor(user),
    } satisfies Comment;
  });

  app.get("/stories/tray", async (request) => {
    const user = requireUser(request);
    await purgeExpiredStories();
    return { users: await storyRings(user.id) };
  });

  app.get("/stories/user/:handle", async (request) => {
    const viewer = request.user;
    const author = await userByHandle((request.params as { handle: string }).handle);
    if (!author || author.banned) throw new ApiError(404, "NOT_FOUND", "Account not found");
    if (viewer && (await blockedEither(viewer.id, author.id))) throw new ApiError(404, "NOT_FOUND", "Account not found");
    const rel = await relationship(viewer?.id ?? null, author.id);
    if (author.is_private && !rel.isSelf && rel.followStatus !== "accepted") {
      throw new ApiError(403, "FORBIDDEN", "This account is private");
    }
    const rows = await q<{
      id: string;
      created_at: Date;
      expires_at: Date;
      storage_key: string;
      external_url: string | null;
      kind: "image" | "video";
      seen: boolean;
    }>(
      `SELECT s.id, s.created_at, s.expires_at, m.storage_key, m.external_url, m.kind,
              EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = $2) AS seen
       FROM stories s JOIN media m ON m.id = s.media_id
       WHERE s.author_id = $1 AND s.expires_at > now()
       ORDER BY s.created_at ASC`,
      [author.id, viewer?.id ?? null],
    );
    const stories: StoryItem[] = rows.map((row) => ({
      id: row.id,
      mediaUrl: signedMediaUrl(row.storage_key, row.external_url),
      mediaKind: row.kind,
      createdAt: iso(row.created_at),
      expiresAt: iso(row.expires_at),
      seen: row.seen,
      author: cardFor(author),
    }));
    return { stories };
  });

  app.post("/stories", async (request, reply) => {
    const user = requireUser(request);
    await limit(`story:${user.id}`, 30, 3600);
    const upload = await readFile(request);
    const media = await saveUpload(user, upload, "story");
    await pool.query(`UPDATE media SET purpose = 'story' WHERE id = $1`, [media.id]);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const story = await one<{ id: string; created_at: Date }>(
      `INSERT INTO stories (author_id, media_id, expires_at) VALUES ($1, $2, $3) RETURNING id, created_at`,
      [user.id, media.id, expires],
    );
    reply.status(201);
    return {
      id: story!.id,
      mediaUrl: signedMediaUrl(media.storage_key, media.external_url),
      mediaKind: media.kind,
      createdAt: iso(story!.created_at),
      expiresAt: expires.toISOString(),
      seen: false,
      author: cardFor(user),
    } satisfies StoryItem;
  });

  app.post("/stories/:id/view", async (request, reply) => {
    const user = requireUser(request);
    const id = (request.params as { id: string }).id;
    const story = await one(`SELECT id FROM stories WHERE id = $1 AND expires_at > now()`, [id]);
    if (!story) throw new ApiError(404, "NOT_FOUND", "Story not found");
    await pool.query(
      `INSERT INTO story_views (story_id, viewer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [id, user.id],
    );
    return reply.status(204).send();
  });

  app.get("/conversations", async (request) => {
    const user = requireUser(request);
    const rows = await q<{ id: string }>(
      `SELECT c.id FROM conversations c
       JOIN conversation_participants p ON p.conversation_id = c.id
       WHERE p.user_id = $1
       ORDER BY c.updated_at DESC LIMIT 50`,
      [user.id],
    );
    const conversations: Conversation[] = [];
    for (const row of rows) conversations.push(await toConversation(row.id, user.id));
    return { conversations };
  });

  app.post("/conversations", async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(openConversationSchema, request.body);
    const other = await userByHandle(body.handle);
    if (!other || other.banned || other.id === user.id) throw new ApiError(404, "NOT_FOUND", "Account not found");
    if (await blockedEither(user.id, other.id)) throw new ApiError(403, "FORBIDDEN", "This account is unavailable");
    const existing = await conversationFor(user.id, other.id);
    if (existing) return toConversation(existing.id, user.id);
    const follows = await one(
      `SELECT 1 FROM follows WHERE status = 'accepted' AND (
         (follower_id = $1 AND followee_id = $2) OR (follower_id = $2 AND followee_id = $1)
       )`,
      [user.id, other.id],
    );
    const created = await tx(async (client) => {
      const conversation = await client.query<{ id: string }>(
        `INSERT INTO conversations (pending, requested_by) VALUES ($1, $2) RETURNING id`,
        [!follows, follows ? null : user.id],
      );
      const id = conversation.rows[0].id;
      await client.query(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES ($1, $2), ($1, $3)`, [
        id,
        user.id,
        other.id,
      ]);
      return id;
    });
    reply.status(201);
    return toConversation(created, user.id);
  });

  app.get("/conversations/:id/messages", async (request) => {
    const user = requireUser(request);
    const id = (request.params as { id: string }).id;
    const conversation = await toConversation(id, user.id);
    await pool.query(
      `UPDATE conversation_participants SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2`,
      [id, user.id],
    );
    const rows = await q<{
      id: string;
      body: string | null;
      media_key: string | null;
      media_kind: "image" | "video" | null;
      external_url: string | null;
      sender_id: string;
      created_at: Date;
    }>(`SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 200`, [id]);
    const messages: DirectMessage[] = rows.map((row) => ({
      id: row.id,
      body: row.body,
      mediaUrl: row.media_key ? signedMediaUrl(row.media_key, row.external_url) : null,
      mediaKind: row.media_kind,
      senderId: row.sender_id,
      createdAt: iso(row.created_at),
    }));
    return { messages, conversation: { ...conversation, unread: false } };
  });

  app.post("/conversations/:id/messages", async (request, reply) => {
    const user = requireUser(request);
    await limit(`dm:${user.id}`, 40, 600);
    const id = (request.params as { id: string }).id;
    const conversation = await toConversation(id, user.id);
    let text = "";
    let media: MediaRow | null = null;
    const contentType = request.headers["content-type"] || "";
    if (contentType.includes("multipart/form-data")) {
      const upload = await readFile(request);
      text = fieldText(upload.file, "body") || "";
      media = await saveUpload(user, upload, "message");
      await pool.query(`UPDATE media SET purpose = 'message' WHERE id = $1`, [media.id]);
    } else {
      const body = (request.body ?? {}) as { body?: string };
      text = (body.body || "").trim();
    }
    if (!text && !media) throw new ApiError(400, "VALIDATION", "Write a message or attach a photo");
    if (text && isSpam(text)) throw new ApiError(400, "VALIDATION", "That message looks like spam");
    const message = await one<{ id: string; created_at: Date }>(
      `INSERT INTO messages (conversation_id, sender_id, body, media_key, media_kind, external_url)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
      [id, user.id, text || null, media?.storage_key ?? null, media?.kind ?? null, media?.external_url ?? null],
    );
    await pool.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [id]);
    if (conversation.pending && conversation.requestedBy && conversation.requestedBy !== user.id) {
      await pool.query(`UPDATE conversations SET pending = false WHERE id = $1`, [id]);
    }
    await notify(conversation.other.id, user.id, "dm", id, text.slice(0, 140) || "Photo");
    reply.status(201);
    return {
      id: message!.id,
      body: text || null,
      mediaUrl: media ? signedMediaUrl(media.storage_key, media.external_url) : null,
      mediaKind: media?.kind ?? null,
      senderId: user.id,
      createdAt: iso(message!.created_at),
    } satisfies DirectMessage;
  });

  app.post("/conversations/:id/accept", async (request) => {
    const user = requireUser(request);
    const id = (request.params as { id: string }).id;
    const conversation = await toConversation(id, user.id);
    if (conversation.requestedBy === user.id) throw new ApiError(400, "VALIDATION", "Waiting for the other person");
    await pool.query(`UPDATE conversations SET pending = false WHERE id = $1`, [id]);
    return toConversation(id, user.id);
  });

  app.get("/notifications", async (request) => {
    const user = requireUser(request);
    const rows = await q<{
      id: string;
      kind: "follow" | "follow_request" | "like" | "comment" | "dm";
      created_at: Date;
      read_at: Date | null;
      ref_id: string | null;
      preview: string | null;
      actor_id: string | null;
      handle: string | null;
      display_name: string | null;
      avatar_key: string | null;
      is_private: boolean | null;
    }>(
      `SELECT n.*, u.handle, u.display_name, u.avatar_key, u.is_private
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.recipient_id = $1
       ORDER BY n.created_at DESC LIMIT 50`,
      [user.id],
    );
    const unread = rows.filter((row) => !row.read_at).length;
    return {
      unread,
      notifications: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        createdAt: iso(row.created_at),
        read: Boolean(row.read_at),
        refId: row.ref_id,
        preview: row.preview,
        actor: row.actor_id
          ? {
              id: row.actor_id,
              handle: row.handle || "",
              displayName: row.display_name || "",
              avatarUrl: row.avatar_key ? signedMediaUrl(row.avatar_key, null) : null,
              isPrivate: Boolean(row.is_private),
            }
          : null,
      })),
    };
  });

  app.post("/notifications/read", async (request, reply) => {
    const user = requireUser(request);
    await pool.query(`UPDATE notifications SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL`, [user.id]);
    return reply.status(204).send();
  });

  app.post("/reports", async (request, reply) => {
    const user = requireUser(request);
    await limit(`report:${user.id}`, 20, 3600);
    const body = parseBody(reportSchema, request.body);
    const report = await one<{ id: string }>(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [user.id, body.targetType, body.targetId, body.reason, body.details ?? ""],
    );
    if (body.targetType === "post") {
      await pool.query(`UPDATE posts SET report_count = report_count + 1 WHERE id = $1`, [body.targetId]);
    }
    reply.status(201);
    return { id: report!.id };
  });

  app.get("/moderation/queue", async (request) => {
    requireAdmin(request);
    const reports = await q<{
      id: string;
      target_type: "post" | "user" | "comment" | "story" | "message";
      target_id: string;
      reason: string;
      details: string;
      status: "open" | "reviewing" | "actioned" | "dismissed";
      created_at: Date;
      reporter_id: string;
      handle: string;
      display_name: string;
      avatar_key: string | null;
      is_private: boolean;
    }>(
      `SELECT r.*, u.handle, u.display_name, u.avatar_key, u.is_private
       FROM reports r JOIN users u ON u.id = r.reporter_id
       WHERE r.status = 'open' ORDER BY r.created_at ASC LIMIT 100`,
    );
    const held = await q<PostRow>(
      `SELECT * FROM posts WHERE moderation_status = 'held' ORDER BY created_at DESC LIMIT 50`,
    );
    return {
      reports: reports.map((row) => ({
        id: row.id,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        details: row.details,
        status: row.status,
        createdAt: iso(row.created_at),
        reporter: {
          id: row.reporter_id,
          handle: row.handle,
          displayName: row.display_name,
          avatarUrl: row.avatar_key ? signedMediaUrl(row.avatar_key, null) : null,
          isPrivate: row.is_private,
        },
      })),
      heldPosts: await hydratePosts(held, request.user?.id ?? null),
    };
  });

  app.post("/moderation/reports/:id", async (request, reply) => {
    requireAdmin(request);
    const body = parseBody(moderateSchema, request.body);
    const report = await one<{ id: string; target_type: string; target_id: string; status: string }>(
      `SELECT * FROM reports WHERE id = $1`,
      [(request.params as { id: string }).id],
    );
    if (!report) throw new ApiError(404, "NOT_FOUND", "Report not found");
    if (body.action === "dismiss") {
      await pool.query(
        `UPDATE reports SET status = 'dismissed', reviewer_note = $2, updated_at = now() WHERE id = $1`,
        [report.id, body.note ?? ""],
      );
    } else if (body.action === "remove_content") {
      await removeTarget(report.target_type, report.target_id);
      await pool.query(
        `UPDATE reports SET status = 'actioned', reviewer_note = $2, updated_at = now() WHERE id = $1`,
        [report.id, body.note ?? "removed"],
      );
    } else {
      const userId = await targetOwner(report.target_type, report.target_id);
      if (userId) await pool.query(`UPDATE users SET banned = true WHERE id = $1 AND role <> 'admin'`, [userId]);
      await pool.query(
        `UPDATE reports SET status = 'actioned', reviewer_note = $2, updated_at = now() WHERE id = $1`,
        [report.id, body.note ?? "suspended"],
      );
    }
    return reply.status(204).send();
  });

  app.post("/moderation/posts/:id/release", async (request, reply) => {
    requireAdmin(request);
    const post = await loadPost((request.params as { id: string }).id);
    if (post.moderation_status !== "held") throw new ApiError(400, "VALIDATION", "Post is not held");
    await pool.query(`UPDATE posts SET moderation_status = 'approved' WHERE id = $1`, [post.id]);
    await fanoutPost(post.author_id, post.id);
    return reply.status(204).send();
  });

  app.get("/me/earnings", async (request) => {
    const user = requireUser(request);
    const query = request.query as { from?: string; to?: string };
    return creatorEarnings(user.id, query.from, query.to);
  });

  app.post("/webhooks/axe", async (request, reply) => {
    const axe = readAxeServerConfig();
    const signature = request.headers["x-axe-signature"];
    const reviewed = await reviewWebhook({
      secret: axe.webhook ? axe.webhookSecret : "",
      raw: request.rawBody ?? "",
      signature: Array.isArray(signature) ? signature[0] : signature,
      body: request.body,
    });
    if (reviewed.status === 404) {
      return reply.status(404).send({ error: { code: "NOT_FOUND", message: "Axe Ads webhook is not configured" } });
    }
    if (reviewed.status === 401) {
      return reply.status(401).send({ error: { code: "UNAUTHORIZED", message: "Invalid signature" } });
    }
    if (reviewed.status === 400 || !reviewed.event) {
      return reply.status(400).send({ error: { code: "VALIDATION", message: "Invalid Axe Ads event" } });
    }
    const status = await storeAxeEvent(reviewed.event);
    return { status };
  });

  registerOauth(app);
  return app;
}

function withAdItems(posts: Awaited<ReturnType<typeof hydratePosts>>) {
  return withAdPolicy(
    posts.map((post) => ({ kind: "post" as const, post })),
    adsConfig.enabled,
  );
}

function fieldText(file: { fields?: Record<string, unknown> }, name: string) {
  const field = file.fields?.[name] as { value?: string } | { value?: string }[] | undefined;
  if (!field) return "";
  if (Array.isArray(field)) return field[0]?.value || "";
  return field.value || "";
}

async function removeTarget(type: string, id: string) {
  if (type === "post") {
    await pool.query(`UPDATE posts SET moderation_status = 'removed' WHERE id = $1`, [id]);
  } else if (type === "comment") {
    const comment = await one<{ post_id: string }>(`DELETE FROM comments WHERE id = $1 RETURNING post_id`, [id]);
    if (comment) {
      await pool.query(`UPDATE posts SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = $1`, [comment.post_id]);
    }
  } else if (type === "story") {
    await pool.query(`DELETE FROM stories WHERE id = $1`, [id]);
  } else if (type === "message") {
    await pool.query(`DELETE FROM messages WHERE id = $1`, [id]);
  } else if (type === "user") {
    await pool.query(`UPDATE users SET banned = true WHERE id = $1 AND role <> 'admin'`, [id]);
  }
}

async function targetOwner(type: string, id: string) {
  if (type === "user") return id;
  if (type === "post") return (await one<{ author_id: string }>(`SELECT author_id FROM posts WHERE id = $1`, [id]))?.author_id ?? null;
  if (type === "comment") return (await one<{ author_id: string }>(`SELECT author_id FROM comments WHERE id = $1`, [id]))?.author_id ?? null;
  if (type === "story") return (await one<{ author_id: string }>(`SELECT author_id FROM stories WHERE id = $1`, [id]))?.author_id ?? null;
  if (type === "message") return (await one<{ sender_id: string }>(`SELECT sender_id FROM messages WHERE id = $1`, [id]))?.sender_id ?? null;
  return null;
}
