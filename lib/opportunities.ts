export type Eligibility = {
  gender?: string; province?: string | null; city?: string | null;
  minCgpa?: number | null; degree?: string | null;
  minSemester?: number | null; maxSemester?: number | null;
};
export type ApplicantProfile = {
  gender?: string | null; province?: string | null; city?: string | null;
  cgpa?: number | null; degree?: string | null; semester?: string | null;
};

export function semesterNumber(value?: string | null): number | null {
  if (!value) return null;
  const match = String(value).match(/\d+/);
  return match ? Number(match[0]) : null;
}

/** Reasons this applicant is ineligible; empty = eligible. Missing profile data = reason (fix profile first). */
export function eligibilityReasons(e: Eligibility, p: ApplicantProfile): string[] {
  const reasons: string[] = [];
  if (e.gender && e.gender !== "all") {
    if (!p.gender) reasons.push("Add your gender to your profile to check eligibility.");
    else if (p.gender !== e.gender) reasons.push(`This opportunity is for ${e.gender} applicants only.`);
  }
  if (e.province) {
    if (!p.province) reasons.push("Add your province to your profile to check eligibility.");
    else if (p.province.trim().toLowerCase() !== e.province.trim().toLowerCase())
      reasons.push(`This opportunity is for ${e.province} applicants only.`);
  }
  if (e.city) {
    if (!p.city) reasons.push("Add your city to your profile to check eligibility.");
    else if (p.city.trim().toLowerCase() !== e.city.trim().toLowerCase())
      reasons.push(`This opportunity is for ${e.city} applicants only.`);
  }
  if (e.minCgpa != null) {
    if (p.cgpa == null) reasons.push("Add your CGPA to your profile to check eligibility.");
    else if (p.cgpa < e.minCgpa) reasons.push(`Minimum CGPA ${e.minCgpa} is required. Your CGPA is ${p.cgpa}.`);
  }
  if (e.degree) {
    if (!p.degree) reasons.push("Add your degree to your profile to check eligibility.");
    else if (!p.degree.trim().toLowerCase().includes(e.degree.trim().toLowerCase()) &&
             !e.degree.trim().toLowerCase().includes(p.degree.trim().toLowerCase()))
      reasons.push(`This opportunity is for ${e.degree} students.`);
  }
  const sem = semesterNumber(p.semester);
  if (e.minSemester != null || e.maxSemester != null) {
    if (sem == null) reasons.push("Add your semester to your profile to check eligibility.");
    else {
      if (e.minSemester != null && sem < e.minSemester) reasons.push(`Semester ${e.minSemester} or above is required.`);
      if (e.maxSemester != null && sem > e.maxSemester) reasons.push(`Semester ${e.maxSemester} or below is required.`);
    }
  }
  return reasons;
}

export function deadlineLabel(deadline: string | Date, now = new Date()): { expired: boolean; label: string } {
  const end = new Date(deadline);
  const ms = end.getTime() - now.getTime();
  if (Number.isNaN(end.getTime())) return { expired: true, label: "Expired" };
  if (ms <= 0) return { expired: true, label: "Expired" };
  const days = Math.ceil(ms / 86400000);
  return { expired: false, label: days === 1 ? "Last day — closes today" : `${days} days left` };
}
