import { fetchWithTimeout } from "@/lib/client";

// API client helpers + shared types for posts/gigs (MongoDB API, same-origin,
// Auth.js session cookie). Normalizers accept the serialized contract shape
// and, defensively, raw Mongoose shapes (authorId/postType/avatarUrl/_id).

export type PostType = "post" | "project" | "gig" | "request";
export type MediaItem = { url: string; type: "image" | "video" | "document"; name: string };
export type ReactionType = "like" | "celebrate" | "support" | "love" | "insightful";
export type Author = {
  id: string;
  name: string;
  role: string;
  company_name?: string | null;
  headline?: string | null;
  institute?: string | null;
  avatar_url: string | null;
  verified?: boolean;
};
export type PostComment = {
  id: string;
  author: Author;
  body: string;
  created_at: string;
};
export type ApiPost = {
  id: string;
  author: Author;
  post_type: PostType;
  title: string | null;
  body: string;
  price: number | null;
  media: MediaItem[];
  likes: string[];
  likers?: { id: string; name: string; avatar_url?: string | null }[];
  comments: PostComment[];
  skills: string[];
  matched_skills: string[];
  match_reason: string | null;
  applied: boolean;
  application_count: number;
  created_at: string;
  saved: boolean;
  kind?: string;
  audience?: string;
  scheduled_at?: string | null;
  link_url?: string | null;
  event_at?: string | null;
  event_location?: string | null;
  reactions?: { user_id: string; type: ReactionType }[];
  poll_options?: { index: number; text: string; votes: string[] }[];
  repost_of?: { id: string; title?: string | null; body?: string; created_at?: string | null; author?: Author; media?: MediaItem[] } | null;
};
/** Back-compat alias for older imports. */
export type GigPost = ApiPost;

export type Person = Author & {
  institute?: string | null;
  degree?: string | null;
  semester?: string | null;
  cgpa?: number | null;
  company_name?: string | null;
  company_type?: string | null;
  industry?: string | null;
  city?: string | null;
  skills?: string[];
  follower_count?: number;
  is_following?: boolean;
  connection_status?: string | null;
  connection_id?: string | null;
  username?: string | null;
  headline?: string | null;
  joined_at?: string | null;
  birthday_month?: number | null;
  birthday_day?: number | null;
  role_change_at?: string | null;
  role_change_label?: string | null;
  last_active_at?: string | null;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Same-origin JSON fetch; throws ApiError with the server's message. */
export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(path, {
      cache: "no-store",
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", 0);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      payload?.error || payload?.message || `Request failed (${response.status}). Please try again.`,
      response.status
    );
  }
  return payload as T;
}

function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

export function normalizeAuthor(raw: unknown): Author {
  const r = rec(raw);
  return {
    id: String(r.id ?? r._id ?? ""),
    name: strOrNull(r.name) || "Talaash member",
    role: strOrNull(r.role) || "Member",
    company_name: strOrNull(r.company_name ?? r.companyName),
    headline: strOrNull(r.headline),
    institute: strOrNull(r.institute),
    avatar_url: strOrNull(r.avatar_url ?? r.avatarUrl),
    verified: Boolean(r.verified),
  };
}

export function normalizePerson(raw: unknown): Person {
  const r = rec(raw);
  return {
    ...normalizeAuthor(raw),
    institute: strOrNull(r.institute),
    degree: strOrNull(r.degree),
    semester: strOrNull(r.semester),
    cgpa: typeof r.cgpa === "number" ? r.cgpa : null,
    company_name: strOrNull(r.company_name ?? r.companyName),
    company_type: strOrNull(r.company_type ?? r.companyType),
    industry: strOrNull(r.industry),
    city: strOrNull(r.city),
    skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
    follower_count: typeof r.follower_count === "number" ? r.follower_count : 0,
    is_following: Boolean(r.is_following),
    connection_status: strOrNull(r.connection_status ?? r.connectionStatus),
    connection_id: strOrNull(r.connection_id ?? r.connectionId),
    username: strOrNull(r.username),
    headline: strOrNull(r.headline),
    joined_at: strOrNull(r.joined_at ?? r.createdAt),
    birthday_month: typeof r.birthday_month === "number" ? r.birthday_month : typeof r.birthdayMonth === "number" && r.showBirthday ? r.birthdayMonth : null,
    birthday_day: typeof r.birthday_day === "number" ? r.birthday_day : typeof r.birthdayDay === "number" && r.showBirthday ? r.birthdayDay : null,
    role_change_at: strOrNull(r.role_change_at ?? r.roleChangeAt),
    role_change_label: strOrNull(r.role_change_label ?? r.roleChangeLabel),
    last_active_at: strOrNull(r.last_active_at ?? r.lastActiveAt),
  };
}

export function normalizeComment(raw: unknown): PostComment {
  const r = rec(raw);
  return {
    id: String(r.id ?? r._id ?? ""),
    author: normalizeAuthor(r.author ?? r.authorId ?? r.profiles),
    body: String(r.body ?? ""),
    created_at: String(r.created_at ?? r.createdAt ?? ""),
  };
}

export function normalizePost(raw: unknown): ApiPost {
  const r = rec(raw);
  const media = Array.isArray(r.media) ? r.media : [];
  const likes = Array.isArray(r.likes) ? r.likes : [];
  const comments = Array.isArray(r.comments) ? r.comments : [];
  const type = String(r.post_type ?? r.postType ?? "post");
  return {
    id: String(r.id ?? r._id ?? ""),
    author: normalizeAuthor(r.author ?? r.authorId ?? r.profiles),
    post_type: (["post", "project", "gig", "request"].includes(type) ? type : "post") as PostType,
    title: strOrNull(r.title),
    body: String(r.body ?? ""),
    price:
      typeof r.price === "number"
        ? r.price
        : r.price != null && r.price !== ""
          ? Number(r.price)
          : null,
    media: media
      .map((item) => {
        const m = rec(item);
        return {
          url: String(m.url ?? ""),
          type: m.type === "video" ? ("video" as const) : m.type === "document" ? ("document" as const) : ("image" as const),
          name: String(m.name ?? ""),
        };
      })
      .filter((item) => item.url),
    likes: likes
      .map((like) =>
        typeof like === "string"
          ? like
          : String(rec(like).user_id ?? rec(like).userId ?? rec(like)._id ?? "")
      )
      .filter(Boolean),
    likers: (Array.isArray(r.likers) ? r.likers : [])
      .map((like) => ({ id: String(rec(like).id ?? ""), name: String(rec(like).name ?? "Member"), avatar_url: strOrNull(rec(like).avatar_url ?? rec(like).avatarUrl) }))
      .filter((like) => like.id),
    comments: comments.map(normalizeComment),
    skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
    matched_skills: Array.isArray(r.matched_skills) ? (r.matched_skills as string[]) : [],
    match_reason: strOrNull(r.match_reason),
    applied: Boolean(r.applied),
    application_count: typeof r.application_count === "number" ? r.application_count : 0,
    created_at: String(r.created_at ?? r.createdAt ?? ""),
    saved: Boolean(r.saved),
    kind: typeof r.kind === "string" ? r.kind : "post",
    audience: typeof r.audience === "string" ? r.audience : "anyone",
    scheduled_at: strOrNull(r.scheduled_at),
    link_url: strOrNull(r.link_url),
    event_at: strOrNull(r.event_at),
    event_location: strOrNull(r.event_location),
    reactions: (Array.isArray(r.reactions) ? r.reactions : []).map((x) => ({ user_id: String(rec(x).user_id ?? ""), type: (["like","celebrate","support","love","insightful"].includes(String(rec(x).type)) ? String(rec(x).type) : "like") as ReactionType })).filter((x) => x.user_id),
    poll_options: (Array.isArray(r.poll_options) ? r.poll_options : []).map((x, i) => ({ index: typeof rec(x).index === "number" ? (rec(x).index as number) : i, text: String(rec(x).text ?? ""), votes: Array.isArray(rec(x).votes) ? (rec(x).votes as unknown[]).map(String) : [] })),
    repost_of: r.repost_of && typeof r.repost_of === "object" ? { id: String(rec(r.repost_of).id ?? ""), title: strOrNull(rec(r.repost_of).title), body: String(rec(r.repost_of).body ?? ""), created_at: strOrNull(rec(r.repost_of).created_at), author: rec(r.repost_of).author ? normalizeAuthor(rec(r.repost_of).author) : undefined, media: (Array.isArray(rec(r.repost_of).media) ? (rec(r.repost_of).media as unknown[]) : []).map((m) => ({ url: String(rec(m).url ?? ""), type: rec(m).type === "video" ? ("video" as const) : ("image" as const), name: String(rec(m).name ?? "") })).filter((m) => m.url) } : null,
  };
}

export async function fetchPostsPage(params: {
  type?: PostType;
  author?: string;
  q?: string;
  mine?: boolean;
  network?: boolean;
  before?: string;
  limit?: number;
} = {}): Promise<{ posts: ApiPost[]; nextBefore: string | null }> {
  const query = new URLSearchParams();
  if (params.type) query.set("type", params.type);
  if (params.author) query.set("author", params.author);
  if (params.q) query.set("q", params.q);
  if (params.mine) query.set("mine", "1");
  if (params.network) query.set("network", "1");
  if (params.before) query.set("before", params.before);
  query.set("limit", String(params.limit || 15));
  const payload = await apiFetch<{ posts?: unknown[]; next_before?: string | null }>(`/api/posts?${query.toString()}`);
  return { posts: (payload.posts || []).map(normalizePost), nextBefore: payload.next_before || null };
}

export async function fetchPosts(params: Parameters<typeof fetchPostsPage>[0] = {}): Promise<ApiPost[]> {
  return (await fetchPostsPage({ limit: 30, ...params })).posts;
}

export async function toggleSavedApi(postId: string, currentlySaved: boolean): Promise<void> {
  if (currentlySaved) {
    await apiFetch(`/api/saved?post_id=${encodeURIComponent(postId)}`, { method: "DELETE" });
  } else {
    await apiFetch("/api/saved", { method: "POST", body: JSON.stringify({ post_id: postId }) });
  }
}

export function timeAgo(value: string): string {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const seconds = Math.max(1, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
