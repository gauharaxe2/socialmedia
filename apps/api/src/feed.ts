import { adsConfig, exploreScore, placeSponsoredSlots, withAdPolicy, type AdPlacement, type AdsMeta, type FeedItem, type StoryRing, type UserCard } from "@snapglint/shared";
import { readAxeServerConfig } from "./axe-config";
import { cache } from "./cache";
import { q } from "./db";
import { signedMediaUrl } from "./media-url";
import { cardFor, hydratePosts, iso } from "./present";
import type { PostRow, UserRow } from "./types";

const HOME_SQL = `
  SELECT p.*
  FROM posts p
  WHERE p.moderation_status = 'approved'
    AND (
      p.author_id = $1
      OR EXISTS (
        SELECT 1 FROM follows f
        WHERE f.follower_id = $1 AND f.followee_id = p.author_id AND f.status = 'accepted'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM blocks b
      WHERE (b.blocker_id = $1 AND b.blocked_id = p.author_id)
         OR (b.blocker_id = p.author_id AND b.blocked_id = $1)
    )
    AND NOT EXISTS (
      SELECT 1 FROM mutes m WHERE m.muter_id = $1 AND m.muted_id = p.author_id
    )
`;

export async function invalidateFeed(userId: string) {
  await cache.del(`feedbuilt:${userId}`);
  await cache.del(`feed:${userId}`);
}

export async function fanoutPost(authorId: string, postId: string) {
  const followers = await q<{ follower_id: string }>(
    `SELECT follower_id FROM follows WHERE followee_id = $1 AND status = 'accepted'`,
    [authorId],
  );
  const targets = [authorId, ...followers.map((row) => row.follower_id)];
  for (const userId of targets) {
    const built = await cache.get(`feedbuilt:${userId}`);
    if (built) await cache.lpushTrim(`feed:${userId}`, postId, 500);
  }
}

async function visibleRows(userId: string, ids: string[]) {
  if (!ids.length) return [];
  return q<PostRow>(
    `${HOME_SQL} AND p.id = ANY($2::uuid[])`,
    [userId, ids],
  );
}

export async function loadHome(userId: string, cursor: { at: string; id: string } | null, limit: number) {
  const built = await cache.get(`feedbuilt:${userId}`);
  let ordered: PostRow[];
  if (!built) {
    ordered = await q<PostRow>(`${HOME_SQL} ORDER BY p.created_at DESC, p.id DESC LIMIT 500`, [userId]);
    for (const row of [...ordered].reverse()) {
      await cache.lpushTrim(`feed:${userId}`, row.id, 500);
    }
    await cache.set(`feedbuilt:${userId}`, "1");
  } else {
    const ids = await cache.lrange(`feed:${userId}`, 0, 499);
    const rows = await visibleRows(userId, ids);
    const byId = new Map(rows.map((row) => [row.id, row]));
    ordered = ids.map((id) => byId.get(id)).filter((row): row is PostRow => Boolean(row));
  }

  const filtered = cursor
    ? ordered.filter((row) => {
        const at = iso(row.created_at);
        return at < cursor.at || (at === cursor.at && row.id < cursor.id);
      })
    : ordered;
  const page = filtered.slice(0, limit);
  const next = filtered.length > limit ? page[page.length - 1] : null;
  return {
    rows: page,
    nextCursor: next ? { at: iso(next.created_at), id: next.id } : null,
  };
}

export async function storyRings(userId: string): Promise<StoryRing[]> {
  const rows = await q<{
    id: string;
    author_id: string;
    created_at: Date;
    storage_key: string;
    external_url: string | null;
    seen: boolean;
    handle: string;
    display_name: string;
    avatar_key: string | null;
    is_private: boolean;
  }>(
    `SELECT s.id, s.author_id, s.created_at, m.storage_key, m.external_url,
            EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = $1) AS seen,
            u.handle, u.display_name, u.avatar_key, u.is_private
     FROM stories s
     JOIN media m ON m.id = s.media_id
     JOIN users u ON u.id = s.author_id
     WHERE s.expires_at > now()
       AND u.banned = false
       AND (
         s.author_id = $1
         OR EXISTS (
           SELECT 1 FROM follows f
           WHERE f.follower_id = $1 AND f.followee_id = s.author_id AND f.status = 'accepted'
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM blocks b
         WHERE (b.blocker_id = $1 AND b.blocked_id = s.author_id)
            OR (b.blocker_id = s.author_id AND b.blocked_id = $1)
       )
     ORDER BY s.created_at DESC`,
    [userId],
  );

  const groups = new Map<string, StoryRing>();
  for (const row of rows) {
    const user: UserCard = {
      id: row.author_id,
      handle: row.handle,
      displayName: row.display_name,
      avatarUrl: row.avatar_key ? signedMediaUrl(row.avatar_key, null) : null,
      isPrivate: row.is_private,
    };
    const existing = groups.get(row.author_id);
    if (!existing) {
      groups.set(row.author_id, {
        user,
        storyIds: [row.id],
        unseen: !row.seen,
        previewUrl: signedMediaUrl(row.storage_key, row.external_url),
        latestAt: iso(row.created_at),
      });
    } else {
      existing.storyIds.push(row.id);
      if (!row.seen) existing.unseen = true;
    }
  }
  for (const ring of groups.values()) ring.storyIds.reverse();
  const list = [...groups.values()];
  list.sort((a, b) => {
    if (a.user.id === userId) return -1;
    if (b.user.id === userId) return 1;
    if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
    return b.latestAt.localeCompare(a.latestAt);
  });
  return list;
}

async function audienceIds(viewerId: string | null) {
  if (!viewerId) {
    const popular = await q<{ id: string }>(
      `SELECT u.id FROM users u
       WHERE u.banned = false AND u.is_private = false
       ORDER BY (
         SELECT count(*) FROM follows f WHERE f.followee_id = u.id AND f.status = 'accepted'
       ) DESC, u.created_at ASC
       LIMIT 5`,
    );
    return popular.map((row) => row.id);
  }
  const followed = await q<{ id: string }>(
    `SELECT followee_id AS id FROM follows WHERE follower_id = $1 AND status = 'accepted'`,
    [viewerId],
  );
  const suggested = await suggestedAccounts(viewerId);
  return [...new Set([viewerId, ...followed.map((row) => row.id), ...suggested.map((person) => person.id)])];
}

export async function rankedExplore(viewer: UserRow | null, limit: number, offset: number) {
  const authors = await audienceIds(viewer?.id ?? null);
  if (!authors.length) return { rows: [], nextOffset: null };
  const rows = await q<PostRow>(
    `SELECT p.* FROM posts p
     JOIN users u ON u.id = p.author_id
     WHERE p.moderation_status = 'approved'
       AND p.visibility = 'public'
       AND u.banned = false
       AND (u.is_private = false OR p.author_id = $1)
       AND p.author_id = ANY($2::uuid[])
       AND ($1::uuid IS NULL OR NOT EXISTS (
         SELECT 1 FROM blocks b
         WHERE (b.blocker_id = $1 AND b.blocked_id = p.author_id)
            OR (b.blocker_id = p.author_id AND b.blocked_id = $1)
       ))
     ORDER BY p.created_at DESC
     LIMIT 120`,
    [viewer?.id ?? null, authors],
  );
  const lang = viewer?.language ?? "en";
  const ranked = [...rows].sort(
    (a, b) =>
      exploreScore(
        {
          createdAt: b.created_at,
          likeCount: b.like_count,
          commentCount: b.comment_count,
          saveCount: b.save_count,
          viewCount: b.view_count,
          reportCount: b.report_count,
          language: b.language,
        },
        lang,
      ) -
      exploreScore(
        {
          createdAt: a.created_at,
          likeCount: a.like_count,
          commentCount: a.comment_count,
          saveCount: a.save_count,
          viewCount: a.view_count,
          reportCount: a.report_count,
          language: a.language,
        },
        lang,
      ),
  );
  const page = ranked.slice(offset, offset + limit);
  return { rows: page, nextOffset: offset + limit < ranked.length ? offset + limit : null };
}

export async function suggestedAccounts(userId: string): Promise<UserCard[]> {
  const rows = await q<UserRow>(
    `SELECT u.* FROM users u
     WHERE u.id <> $1 AND u.banned = false AND u.is_private = false
       AND NOT EXISTS (
         SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followee_id = u.id
       )
       AND NOT EXISTS (
         SELECT 1 FROM blocks b
         WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1)
       )
     ORDER BY (
       SELECT count(*) FROM follows f WHERE f.followee_id = u.id AND f.status = 'accepted'
     ) DESC, u.created_at ASC
     LIMIT 5`,
    [userId],
  );
  return rows.map(cardFor);
}

const DEFAULT_PLACEMENTS: Array<Pick<AdPlacement, "surface" | "everyN" | "frequencyCap" | "label">> = [
  { surface: "feed", everyN: 8, frequencyCap: 3, label: "Sponsored" },
  { surface: "stories", everyN: 5, frequencyCap: 2, label: "Sponsored" },
  { surface: "reels", everyN: 6, frequencyCap: 3, label: "Sponsored" },
];

export async function adsMeta(): Promise<AdsMeta> {
  const axe = readAxeServerConfig();
  const rows = await q<{
    surface: "feed" | "stories" | "reels";
    every_n: number;
    frequency_cap: number;
    label: string;
  }>(`SELECT surface, every_n, frequency_cap, label FROM ad_placements ORDER BY surface`);
  const source =
    rows.length > 0
      ? rows.map((row) => ({
          surface: row.surface,
          everyN: row.every_n,
          frequencyCap: row.frequency_cap,
          label: row.label || "Sponsored",
        }))
      : DEFAULT_PLACEMENTS;
  const placements: AdPlacement[] = source.map((row) => {
    const placement = row.surface === "feed" ? "feed" : "story";
    const enabled = row.surface === "feed" ? axe.feed : axe.story;
    return {
      ...row,
      placement,
      placementId: placement === "feed" ? axe.placements.feed : axe.placements.story,
      enabled,
    };
  });
  return {
    enabled: axe.enabled,
    provider: axe.enabled ? "axe-ads" : null,
    surfaces: adsConfig.surfaces,
    placements,
    banner: {
      enabled: axe.banner,
      placementId: axe.placements.banner,
      label: "Sponsored",
    },
  };
}

async function suggestionPosts(userId: string) {
  const people = await suggestedAccounts(userId);
  const ids = people.map((person) => person.id);
  if (!ids.length) return [];
  return q<PostRow>(
    `SELECT p.* FROM posts p
     WHERE p.moderation_status = 'approved'
       AND p.visibility = 'public'
       AND p.author_id = ANY($1::uuid[])
     ORDER BY p.created_at DESC
     LIMIT 12`,
    [ids],
  );
}

export async function buildFeed(user: UserRow, cursor: { at: string; id: string } | null, limit: number) {
  const home = await loadHome(user.id, cursor, limit);
  const posts = await hydratePosts(home.rows, user.id);
  const items: FeedItem[] = posts.map((post) => ({ kind: "post", post, source: "following" }));
  if (!cursor) {
    const seen = new Set(home.rows.map((row) => row.id));
    const extra = await hydratePosts(
      (await suggestionPosts(user.id)).filter((row) => !seen.has(row.id)),
      user.id,
    );
    items.push(...extra.map((post) => ({ kind: "post" as const, post, source: "suggested" as const })));
    const [rings, following] = await Promise.all([
      storyRings(user.id),
      q<{ n: number }>(`SELECT count(*)::int AS n FROM follows WHERE follower_id = $1 AND status = 'accepted'`, [
        user.id,
      ]),
    ]);
    items.unshift({ kind: "story_tray", users: rings });
    if ((following[0]?.n ?? 0) < 3) {
      const users = await suggestedAccounts(user.id);
      if (users.length) items.splice(1, 0, { kind: "suggested_accounts", users });
    }
  }
  const axe = readAxeServerConfig();
  const meta = await adsMeta();
  const feedPlacement = meta.placements.find((row) => row.surface === "feed");
  const reelPlacement = meta.placements.find((row) => row.surface === "reels");
  const placed = placeSponsoredSlots(items, {
    enabled: axe.enabled,
    feedEvery: feedPlacement?.enabled ? feedPlacement.everyN : 0,
    reelsEvery: reelPlacement?.enabled ? reelPlacement.everyN : 0,
    country: "PK",
    label: feedPlacement?.label || "Sponsored",
    feedPlacementId: axe.placements.feed,
    storyPlacementId: axe.placements.story,
  });
  return {
    items: withAdPolicy(placed, axe.enabled),
    nextCursor: home.nextCursor,
    ads: meta,
  };
}
