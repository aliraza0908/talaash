import mongoose from "mongoose";
import { isTrusted, studentVerification } from "@/lib/server/student-verification";

// Shared serializers so every route returns the exact API contract shapes
// (snake_case, string ids, ISO dates) regardless of Mongoose internals.

export function isValidId(value: unknown): value is string {
  return typeof value === "string" && mongoose.Types.ObjectId.isValid(value);
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDoc = Record<string, any> | null | undefined;

/** Author block for posts: {id,name,role,avatar_url,verified}. */
export function serializeAuthor(user: AnyDoc) {
  if (!user || typeof user !== "object" || !user._id) {
    return { id: "", name: "Talaash member", role: "Student", avatar_url: null, verified: false, verification_badge: null };
  }
  return {
    id: String(user._id),
    name: user.name || "Talaash member",
    role: user.role || "Student",
    company_name: user.companyName || null,
    avatar_url: user.avatarUrl || null,
    verified: isTrusted(user),
    verification_badge: studentVerification(user).badge,
  };
}

/** Comment author block: {id,name,role,avatar_url}. */
export function serializeCommentAuthor(user: AnyDoc) {
  const author = serializeAuthor(user);
  return { id: author.id, name: author.name, role: author.role, avatar_url: author.avatar_url };
}

/**
 * Serialize a lean Post doc. Requires authorId and comments.authorId to be
 * populated. `saved` is the signed-in user's saved flag for this post.
 */
export type SerializePostExtra = {
  matched_skills?: string[];
  match_reason?: string | null;
  applied?: boolean;
  application_count?: number;
};

export function serializePost(post: AnyDoc, saved = false, extra: SerializePostExtra = {}) {
  if (!post) return null;
  return {
    id: String(post._id),
    author: serializeAuthor(post.authorId),
    post_type: post.postType || "post",
    title: post.title || null,
    body: post.body || "",
    price: typeof post.price === "number" ? post.price : null,
    media: Array.isArray(post.media)
      ? post.media.map((item: AnyDoc) => ({
          url: item?.url || "",
          type: item?.type || "image",
          name: item?.name || null,
        }))
      : [],
    likes: Array.isArray(post.likes)
      ? post.likes.map((like: AnyDoc) => String(like?._id || like))
      : [],
    likers: Array.isArray(post.likes)
      ? post.likes
          .filter((like: AnyDoc) => like && typeof like === "object" && like._id)
          .map((like: AnyDoc) => ({ id: String(like?._id), name: like?.name || "Member", avatar_url: like?.avatarUrl || null }))
      : [],
    comments: Array.isArray(post.comments)
      ? post.comments.map((comment: AnyDoc) => ({
          id: String(comment?._id || ""),
          author: serializeCommentAuthor(comment?.authorId),
          body: comment?.body || "",
          created_at: iso(comment?.createdAt),
        }))
      : [],
    skills: Array.isArray(post.skills) ? post.skills.filter((s: AnyDoc) => typeof s === "string") : [],
    matched_skills: extra.matched_skills || [],
    match_reason: extra.match_reason || null,
    applied: Boolean(extra.applied),
    application_count: typeof extra.application_count === "number" ? extra.application_count : 0,
    created_at: iso(post.createdAt),
    saved: Boolean(saved),
  };
}

export function serializeMessage(message: AnyDoc) {
  if (!message) return null;
  return {
    id: String(message._id),
    conversation_id: String(message.conversationId),
    sender_id: String(message.senderId),
    body: message.body || "",
    attachment_url: message.attachmentUrl || null,
    attachment_name: message.attachmentName || null,
    attachment_type: message.attachmentType || null,
    attachment_size: message.attachmentSize ?? null,
    created_at: iso(message.createdAt),
  };
}

export { iso as toIso };
