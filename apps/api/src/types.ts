export type UserRow = {
  id: string;
  handle: string;
  email: string;
  password_hash: string;
  display_name: string;
  bio: string;
  avatar_key: string | null;
  language: "en" | "ur";
  is_private: boolean;
  role: "user" | "admin";
  hidden_words: string[] | null;
  banned: boolean;
  username_set: boolean;
  password_set: boolean;
  folded_name: string;
  created_at: Date;
};

export type PostRow = {
  id: string;
  author_id: string;
  kind: "photo" | "carousel" | "video";
  caption: string;
  folded_caption: string;
  language: "en" | "ur";
  visibility: "public" | "followers";
  moderation_status: "approved" | "held" | "removed";
  like_count: number;
  comment_count: number;
  save_count: number;
  view_count: number;
  report_count: number;
  created_at: Date;
};

export type MediaRow = {
  id: string;
  owner_id: string;
  post_id: string | null;
  kind: "image" | "video";
  storage_key: string;
  external_url: string | null;
  content_type: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  position: number;
  purpose: string;
  created_at: Date;
};
