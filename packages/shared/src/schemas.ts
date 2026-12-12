import { z } from "zod";

export const langSchema = z.enum(["en", "ur"]);

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._]{3,24}$/, "Handle must be 3–24 characters: letters, numbers, dots, underscores");

export const signupSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(72),
  handle: handleSchema,
  displayName: z.string().trim().min(1).max(50),
  language: langSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(72),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(50).optional(),
  bio: z.string().trim().max(160).optional(),
  language: langSchema.optional(),
  isPrivate: z.boolean().optional(),
  hiddenWords: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
});

export const createPostSchema = z.object({
  caption: z.string().trim().max(2200).default(""),
  mediaIds: z.array(z.string().uuid()).min(1).max(10),
  language: langSchema.optional(),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1).max(1000),
  parentId: z.string().uuid().nullable().optional(),
});

export const reportSchema = z.object({
  targetType: z.enum(["post", "user", "comment", "story", "message"]),
  targetId: z.string().uuid(),
  reason: z.enum(["spam", "harassment", "hate", "nudity", "violence", "other"]),
  details: z.string().trim().max(500).optional(),
});

export const moderateSchema = z.object({
  action: z.enum(["dismiss", "remove_content", "suspend_user"]),
  note: z.string().trim().max(500).optional(),
});

export const messageSchema = z.object({
  body: z.string().trim().max(2000).optional(),
});

export const openConversationSchema = z.object({
  handle: handleSchema,
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
