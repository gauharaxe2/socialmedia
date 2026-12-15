import type { AuthUser, OAuthProviderId, PostCard, PublicUser, UserCard } from "@snapglint/shared";
import { q } from "./db";
import { signedMediaUrl } from "./media-url";
import type { MediaRow, PostRow, UserRow } from "./types";

export function iso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function cardFor(user: UserRow): UserCard {
  return {
    id: user.id,
    handle: user.handle,
    displayName: user.display_name,
    avatarUrl: user.avatar_key
      ? user.avatar_key.startsWith("http")
        ? user.avatar_key
        : signedMediaUrl(user.avatar_key, null)
      : null,
    isPrivate: user.is_private,
  };
}

export async function relationship(viewerId: string | null, userId: string) {
  if (!viewerId || viewerId === userId) {
    return { following: false, followStatus: "none" as const, blocked: false, muted: false, isSelf: viewerId === userId };
  }
  const [follow, block, mute] = await Promise.all([
    q<{ status: "pending" | "accepted" }>(
      `SELECT status FROM follows WHERE follower_id = $1 AND followee_id = $2`,
      [viewerId, userId],
    ),
    q(
      `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1`,
      [viewerId, userId],
    ),
    q(`SELECT 1 FROM mutes WHERE muter_id = $1 AND muted_id = $2 LIMIT 1`, [viewerId, userId]),
  ]);
  const status = follow[0]?.status;
  return {
    following: status === "accepted",
    followStatus: status ?? ("none" as const),
    blocked: block.length > 0,
    muted: mute.length > 0,
    isSelf: false,
  };
}

export async function toPublicUser(user: UserRow, viewerId: string | null): Promise<PublicUser> {
  const [counts, rel] = await Promise.all([
    q<{ posts: number; followers: number; following: number }>(
      `SELECT
         (SELECT count(*)::int FROM posts p WHERE p.author_id = $1 AND p.moderation_status = 'approved') AS posts,
         (SELECT count(*)::int FROM follows f WHERE f.followee_id = $1 AND f.status = 'accepted') AS followers,
         (SELECT count(*)::int FROM follows f WHERE f.follower_id = $1 AND f.status = 'accepted') AS following`,
      [user.id],
    ),
    relationship(viewerId, user.id),
  ]);
  const stats = counts[0] ?? { posts: 0, followers: 0, following: 0 };
  const postsHidden = user.banned || rel.blocked || (user.is_private && !rel.isSelf && rel.followStatus !== "accepted");
  return {
    ...cardFor(user),
    bio: postsHidden && !rel.isSelf ? "" : user.bio,
    language: user.language,
    role: user.role,
    counts: stats,
    viewer: viewerId ? rel : null,
    postsHidden,
  };
}

export async function connectedProviderIds(userId: string): Promise<OAuthProviderId[]> {
  const rows = await q<{ provider: OAuthProviderId }>(
    `SELECT provider FROM oauth_accounts WHERE user_id = $1 ORDER BY provider`,
    [userId],
  );
  return rows.map((row) => row.provider);
}

export function toAuthUser(user: UserRow, profile: PublicUser, connectedProviders: OAuthProviderId[] = []): AuthUser {
  return {
    ...profile,
    email: user.email,
    hiddenWords: user.hidden_words ?? [],
    usernameSet: user.username_set !== false,
    passwordSet: user.password_set !== false,
    connectedProviders,
    postsHidden: false,
    viewer: {
      following: false,
      followStatus: "none",
      blocked: false,
      muted: false,
      isSelf: true,
    },
  };
}

export async function hydratePosts(rows: PostRow[], viewerId: string | null): Promise<PostCard[]> {
  if (!rows.length) return [];
  const postIds = rows.map((row) => row.id);
  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  const [media, authors, tags, likes, saves] = await Promise.all([
    q<MediaRow>(
      `SELECT * FROM media WHERE post_id = ANY($1::uuid[]) AND purpose = 'post' ORDER BY position ASC`,
      [postIds],
    ),
    q<UserRow>(`SELECT * FROM users WHERE id = ANY($1::uuid[])`, [authorIds]),
    q<{ post_id: string; tag: string }>(
      `SELECT ph.post_id, h.tag FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id WHERE ph.post_id = ANY($1::uuid[])`,
      [postIds],
    ),
    viewerId
      ? q<{ post_id: string }>(`SELECT post_id FROM likes WHERE user_id = $1 AND post_id = ANY($2::uuid[])`, [
          viewerId,
          postIds,
        ])
      : Promise.resolve([]),
    viewerId
      ? q<{ post_id: string }>(`SELECT post_id FROM saves WHERE user_id = $1 AND post_id = ANY($2::uuid[])`, [
          viewerId,
          postIds,
        ])
      : Promise.resolve([]),
  ]);
  const authorMap = new Map(authors.map((author) => [author.id, author]));
  const liked = new Set(likes.map((row) => row.post_id));
  const saved = new Set(saves.map((row) => row.post_id));
  return rows
    .map((row) => {
      const author = authorMap.get(row.author_id);
      if (!author) return null;
      const postMedia = media.filter((item) => item.post_id === row.id);
      return {
        id: row.id,
        kind: row.kind,
        caption: row.caption,
        language: row.language,
        createdAt: iso(row.created_at),
        likeCount: row.like_count,
        commentCount: row.comment_count,
        saveCount: row.save_count,
        viewCount: row.view_count,
        reportCount: row.report_count,
        liked: liked.has(row.id),
        saved: saved.has(row.id),
        author: cardFor(author),
        media: postMedia.map((item) => ({
          id: item.id,
          kind: item.kind,
          url: signedMediaUrl(item.storage_key, item.external_url),
          width: item.width,
          height: item.height,
          durationMs: item.duration_ms,
          position: item.position,
        })),
        hashtags: tags.filter((tag) => tag.post_id === row.id).map((tag) => tag.tag),
      } satisfies PostCard;
    })
    .filter((post): post is PostCard => Boolean(post));
}
