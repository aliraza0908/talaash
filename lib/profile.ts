import { fetchWithTimeout } from "@/lib/client";

// Profile type + client helper for the MongoDB API (Auth.js session cookie).
// Field names match the serialized API contract (snake_case).

export type ProfileRow = {
  id: string;
  name: string;
  email: string | null;
  role: string;
  institute: string | null;
  degree: string | null;
  semester: string | null;
  city: string | null;
  skills: string[] | null;
  bio: string | null;
  work_wanted: string | null;
  company_name: string | null;
  company_type: string | null;
  industry: string | null;
  description: string | null;
  avatar_url: string | null;
  verified?: boolean;
  institute_verified?: boolean;
  is_admin?: boolean;
};

/** Tolerate raw Mongoose shapes (avatarUrl/_id) while the API settles. */
export function normalizeProfile(raw: unknown): ProfileRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    id: String(r.id ?? r._id ?? ""),
    name: str(r.name) || "Talaash member",
    email: str(r.email),
    role: str(r.role) || "Student",
    institute: str(r.institute),
    degree: str(r.degree),
    semester: str(r.semester),
    city: str(r.city),
    skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
    bio: str(r.bio),
    work_wanted: str(r.work_wanted ?? r.workWanted),
    company_name: str(r.company_name ?? r.companyName),
    company_type: str(r.company_type ?? r.companyType),
    industry: str(r.industry),
    description: str(r.description),
    avatar_url: str(r.avatar_url ?? r.avatarUrl),
    verified: Boolean(r.verified),
    institute_verified: Boolean(r.institute_verified),
    is_admin: Boolean(r.is_admin || r.isAdmin || r.role === "Admin" || r.role === "admin"),
  };
}

export type OwnProfileResult =
  | { profile: ProfileRow; signedOut: false; error: null }
  | { profile: null; signedOut: boolean; error: string | null };

/** GET /api/profile — 401 means signed out (not an error to shout about). */
export async function fetchOwnProfile(): Promise<OwnProfileResult> {
  try {
    const response = await fetchWithTimeout("/api/profile", { cache: "no-store" });
    if (response.status === 401) return { profile: null, signedOut: true, error: null };
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { profile: null, signedOut: false, error: payload.error || "Your profile could not be loaded." };
    }
    const profile = normalizeProfile(payload.profile);
    if (!profile) return { profile: null, signedOut: false, error: "Your profile could not be loaded." };
    return { profile, signedOut: false, error: null };
  } catch {
    return { profile: null, signedOut: false, error: "Could not reach the server. Check your connection and reload." };
  }
}
