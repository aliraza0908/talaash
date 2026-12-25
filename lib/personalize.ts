// Personalized opportunity ranking (professional retention, 25 Dec 2026).
// A student sees their own field / semester / university first. Pure
// functions: the score only orders real opportunities, and every reason
// shown is a true, checkable match — never an invented percentage.
import { eligibilityReasons, semesterNumber, type Eligibility } from "./opportunities";

export type ViewerProfile = {
  role?: string | null;
  institute?: string | null; degree?: string | null; semester?: string | null;
  city?: string | null; province?: string | null; gender?: string | null;
  cgpa?: number | null; skills?: string[] | null;
  oppPrefs?: { types?: string[]; keywords?: string; alerts?: boolean } | null;
};

export type ScorableOpp = {
  type?: string; title?: string; description?: string; organization?: string | null;
  deadline?: string | Date; eligibility?: Eligibility | null;
};

const norm = (v: unknown) => String(v || "").trim().toLowerCase();
const STOP = new Set(["university", "institute", "college", "of", "the", "and", "pakistan", "campus", "bs", "bachelor", "science", "degree", "students", "student"]);

/** Meaningful words from a degree/institute name, e.g. "software", "comsats", "sahiwal". */
export function fieldWords(value?: string | null): string[] {
  return [...new Set(norm(value).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}

export function scoreOpportunity(opp: ScorableOpp, viewer: ViewerProfile | null | undefined): { score: number; reasons: string[] } {
  if (!viewer || viewer.role !== "Student") return { score: 0, reasons: [] };
  const e = opp.eligibility || {};
  const text = norm(`${opp.title || ""} ${opp.description || ""} ${opp.organization || ""}`);
  const reasons: string[] = [];
  let score = 0;

  // Eligible right now (all stated conditions met) beats everything else.
  const blockers = eligibilityReasons(e, viewer);
  if (blockers.length === 0) { score += 30; reasons.push("You are eligible"); }
  else score -= 25;

  // Field: eligibility degree matches, or degree words appear in the post.
  const degreeWords = fieldWords(viewer.degree);
  if (e.degree && viewer.degree && (norm(viewer.degree).includes(norm(e.degree)) || norm(e.degree).includes(norm(viewer.degree)))) {
    score += 25; reasons.push(`For ${viewer.degree} students`);
  } else if (degreeWords.some((w) => text.includes(w))) {
    score += 15; reasons.push("Matches your field");
  }

  // Semester inside the stated range.
  const sem = semesterNumber(viewer.semester);
  if (sem != null && (e.minSemester != null || e.maxSemester != null)
    && (e.minSemester == null || sem >= e.minSemester) && (e.maxSemester == null || sem <= e.maxSemester)) {
    score += 15; reasons.push(`Open to semester ${sem}`);
  }

  // Own university named in the post/organization.
  const instituteWords = fieldWords(viewer.institute);
  if (instituteWords.length && instituteWords.some((w) => text.includes(w))) {
    score += 20; reasons.push("From your university");
  }

  // Skills named in the post.
  const matchedSkills = (viewer.skills || []).filter((s) => s && text.includes(norm(s))).slice(0, 3);
  if (matchedSkills.length) { score += Math.min(24, matchedSkills.length * 8); reasons.push(`Matches your skills: ${matchedSkills.join(", ")}`); }

  // Place.
  if (e.city && viewer.city && norm(e.city) === norm(viewer.city)) { score += 10; reasons.push(`In ${viewer.city}`); }
  else if (e.province && viewer.province && norm(e.province) === norm(viewer.province)) { score += 6; reasons.push(`In ${viewer.province}`); }

  // The member's own preferences.
  if ((viewer.oppPrefs?.types || []).includes(String(opp.type))) { score += 8; reasons.push("Type you asked for"); }
  const keywords = norm(viewer.oppPrefs?.keywords).split(/[, ]+/).filter(Boolean);
  if (keywords.some((k) => text.includes(k))) { score += 8; reasons.push("Matches your keywords"); }

  return { score, reasons: [...new Set(reasons)].slice(0, 4) };
}

/** Reminder window for a deadline: 2 = closes in 1–2 days, 1 = last day, 0 = no reminder. */
export function reminderWindow(deadline: string | Date, now = new Date()): 0 | 1 | 2 {
  const ms = new Date(deadline).getTime() - now.getTime();
  if (Number.isNaN(ms) || ms <= 0) return 0;
  if (ms <= 24 * 3600 * 1000) return 1;
  if (ms <= 48 * 3600 * 1000) return 2;
  return 0;
}

/** Opt-in WhatsApp self-reminder link. Talaash never sends bulk WhatsApp. */
export function whatsappReminderLink(title: string, deadline: string | Date): string {
  const when = new Date(deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const text = `Reminder: "${title}" on Talaash closes on ${when}. Apply here: https://talaash.microx.tech/opportunities`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
