import type { AdSlotItem, AdsMeta } from "./ads";

export type Lang = "en" | "ur";
export type PostKind = "photo" | "carousel" | "video";
export type MediaKind = "image" | "video";
export type FollowState = "none" | "pending" | "accepted";
export type ReportTarget = "post" | "user" | "comment" | "story" | "message";
export type ReportReason = "spam" | "harassment" | "hate" | "nudity" | "violence" | "other";
export type NotificationKind = "follow" | "follow_request" | "like" | "comment" | "dm";

export type UserCard = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
};

export type PublicUser = UserCard & {
  bio: string;
  language: Lang;
  role: "user" | "admin";
  counts: { posts: number; followers: number; following: number };
  viewer: {
    following: boolean;
    followStatus: FollowState;
    blocked: boolean;
    muted: boolean;
    isSelf: boolean;
  } | null;
  postsHidden: boolean;
};

export type OAuthProviderId = "google" | "meta" | "x" | "microsoft";

export type AuthUser = PublicUser & {
  email: string;
  hiddenWords: string[];
  usernameSet: boolean;
  passwordSet: boolean;
  connectedProviders: OAuthProviderId[];
};

export type MediaAsset = {
  id: string;
  kind: MediaKind;
  url: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  position: number;
};

export type PostCard = {
  id: string;
  kind: PostKind;
  caption: string;
  language: Lang;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  viewCount: number;
  reportCount: number;
  liked: boolean;
  saved: boolean;
  author: UserCard;
  media: MediaAsset[];
  hashtags: string[];
};

export type Comment = {
  id: string;
  body: string;
  createdAt: string;
  parentId: string | null;
  author: UserCard;
};

export type StoryRing = {
  user: UserCard;
  storyIds: string[];
  unseen: boolean;
  previewUrl: string;
  latestAt: string;
};

export type StoryItem = {
  id: string;
  mediaUrl: string;
  mediaKind: MediaKind;
  createdAt: string;
  expiresAt: string;
  seen: boolean;
  author: UserCard;
};

export type Conversation = {
  id: string;
  pending: boolean;
  requestedBy: string | null;
  updatedAt: string;
  other: UserCard;
  lastMessage: {
    body: string | null;
    mediaUrl: string | null;
    createdAt: string;
    senderId: string;
  } | null;
  unread: boolean;
};

export type DirectMessage = {
  id: string;
  body: string | null;
  mediaUrl: string | null;
  mediaKind: MediaKind | null;
  senderId: string;
  createdAt: string;
};

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  read: boolean;
  refId: string | null;
  preview: string | null;
  actor: UserCard | null;
};

export type ReportItem = {
  id: string;
  targetType: ReportTarget;
  targetId: string;
  reason: string;
  details: string;
  status: "open" | "reviewing" | "actioned" | "dismissed";
  createdAt: string;
  reporter: UserCard;
};

export type ModerationQueue = {
  reports: ReportItem[];
  heldPosts: PostCard[];
};

export type SuggestedItem = {
  kind: "suggested_accounts";
  users: UserCard[];
};

export type StoryTrayItem = {
  kind: "story_tray";
  users: StoryRing[];
};

export type PostFeedItem = {
  kind: "post";
  post: PostCard;
  source?: "following" | "suggested";
};

export type FeedItem = PostFeedItem | StoryTrayItem | SuggestedItem | AdSlotItem;

export type FeedResponse = {
  items: FeedItem[];
  nextCursor: string | null;
  ads: AdsMeta;
};

export type SearchResponse = {
  users: UserCard[];
  hashtags: { tag: string; count: number }[];
  posts: PostCard[];
};

export type FollowRequest = {
  user: UserCard;
  createdAt: string;
};
