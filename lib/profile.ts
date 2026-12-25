import { fetchWithTimeout } from "@/lib/client";

// Profile type + client helper for the MongoDB API (Auth.js session cookie).
// Field names match the serialized API contract (snake_case).

export type StudentProject = { title: string; description: string; link: string | null };
export type StudentInternship = { organization: string; role: string; duration: string };
export type Affiliation = {
  company_id: string;
  company_name: string | null;
  company_avatar_url: string | null;
  role: string;
};
export type CompanyPerson = {
  id: string;
  name: string;
  avatar_url: string | null;
  institute: string | null;
  degree: string | null;
  semester: string | null;
  city: string | null;
  skills: string[];
  affiliation_role: string;
};

export type Certification = { name: string; issuer: string | null; issued: string | null; credential_id: string | null; url: string | null };
export type ProfileSuggestion = {
  id: string; name: string; role: string; avatar_url: string | null;
  company_name: string | null; industry: string | null; institute: string | null;
  degree?: string | null; city: string | null; skills?: string[];
  username: string | null; headline: string | null; reason?: string; connection_status?: string | null; connection_id?: string | null;
};
export type ProfileRow = {
  username?: string | null;
  headline?: string | null;
  cover_url?: string | null;
  open_to?: string[];
  services?: string[];
  certifications?: Certification[];
  connections_count?: number;
  follower_count?: number;
  following_count?: number;
  interests?: ProfileSuggestion[];
  suggestions?: ProfileSuggestion[];
  dashboard?: { profile_views: number; post_impressions: number; search_appearances: number;
    viewers?: { person: { id: string; name: string; avatar_url: string | null; headline: string | null; role: string }; at: string | null }[];
    impression_posts?: { post_id: string; title: string; count: number }[];
    searchers?: { person: { id: string; name: string; avatar_url: string | null; headline: string | null; role: string }; at: string | null }[];
  } | null;
  featured?: { kind: string; title: string; url: string | null; post_id: string | null; media_url: string | null }[];
  courses?: { name: string; provider: string | null }[];
  education_extra?: { school: string; degree: string | null; period: string | null }[];
  recommendations?: { from_id: string | null; from_name: string; from_avatar_url: string | null; text: string; created_at: string | null }[];
  website?: string | null;
  birthday_month?: number | null;
  birthday_day?: number | null;
  show_birthday?: boolean;
  joined_at?: string | null;
  last_active_at?: string | null;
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
  verification_badge?: string | null;
  student_verification_status?: string | null;
  student_verification_method?: string | null;
  cgpa?: number | null;
  gender?: string | null;
  province?: string | null;
  projects?: StudentProject[];
  internships?: StudentInternship[];
  affiliations?: Affiliation[];
  people?: CompanyPerson[];
  roll_number?: string | null;
  phone?: string | null;
  show_phone?: boolean;
  weekly_digest?: boolean;
  profile_complete?: boolean;
  company_status?: string | null;
  student_card_submitted?: boolean;
  student_card_rejection_reason?: string | null;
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
    verification_badge: str(r.verification_badge),
    student_verification_status: str(r.student_verification_status),
    student_verification_method: str(r.student_verification_method),
    cgpa: typeof r.cgpa === "number" ? r.cgpa : null,
    gender: str(r.gender),
    province: str(r.province),
    projects: Array.isArray(r.projects)
      ? (r.projects as Record<string, unknown>[]).map((item) => ({
          title: str(item.title) || "",
          description: str(item.description) || "",
          link: str(item.link),
        })).filter((item) => item.title)
      : [],
    internships: Array.isArray(r.internships)
      ? (r.internships as Record<string, unknown>[]).map((item) => ({
          organization: str(item.organization) || "",
          role: str(item.role) || "",
          duration: str(item.duration) || "",
        })).filter((item) => item.organization)
      : [],
    affiliations: Array.isArray(r.affiliations)
      ? (r.affiliations as Record<string, unknown>[]).map((item) => ({
          company_id: String(item.company_id ?? item.companyId ?? ""),
          company_name: str(item.company_name),
          company_avatar_url: str(item.company_avatar_url),
          role: str(item.role) || "",
        })).filter((item) => item.company_id)
      : [],
    people: Array.isArray(r.people) ? (r.people as CompanyPerson[]) : [],
    username: str(r.username),
    headline: str(r.headline),
    cover_url: str(r.cover_url ?? r.coverUrl),
    open_to: Array.isArray(r.open_to) ? (r.open_to as string[]) : [],
    services: Array.isArray(r.services) ? (r.services as string[]) : [],
    certifications: Array.isArray(r.certifications)
      ? (r.certifications as Record<string, unknown>[]).map((item) => ({
          name: str(item.name) || "",
          issuer: str(item.issuer),
          issued: str(item.issued),
          credential_id: str(item.credential_id ?? item.credentialId),
          url: str(item.url),
        })).filter((item) => item.name)
      : [],
    connections_count: typeof r.connections_count === "number" ? r.connections_count : undefined,
    follower_count: typeof r.follower_count === "number" ? r.follower_count : undefined,
    following_count: typeof r.following_count === "number" ? r.following_count : undefined,
    interests: Array.isArray(r.interests) ? (r.interests as ProfileSuggestion[]) : [],
    suggestions: Array.isArray(r.suggestions) ? (r.suggestions as ProfileSuggestion[]) : [],
    dashboard: r.dashboard && typeof r.dashboard === "object"
      ? (r.dashboard as ProfileRow["dashboard"])
      : null,
    featured: Array.isArray(r.featured) ? (r.featured as ProfileRow["featured"]) : [],
    courses: Array.isArray(r.courses) ? (r.courses as ProfileRow["courses"]) : [],
    education_extra: Array.isArray(r.education_extra) ? (r.education_extra as ProfileRow["education_extra"]) : [],
    recommendations: Array.isArray(r.recommendations) ? (r.recommendations as ProfileRow["recommendations"]) : [],
    website: str(r.website),
    birthday_month: typeof r.birthday_month === "number" ? r.birthday_month : null,
    birthday_day: typeof r.birthday_day === "number" ? r.birthday_day : null,
    show_birthday: Boolean(r.show_birthday),
    joined_at: str(r.joined_at),
    last_active_at: str(r.last_active_at),
    phone: str(r.phone),
    show_phone: Boolean(r.show_phone),
    weekly_digest: Boolean(r.weekly_digest),
    company_status: str(r.company_status),
    roll_number: str(r.roll_number),
    student_card_submitted: Boolean(r.student_card_submitted),
    student_card_rejection_reason: str(r.student_card_rejection_reason),
    profile_complete: Boolean(r.profile_complete),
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
