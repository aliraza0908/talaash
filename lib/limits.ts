// Shared text limits for every user input on Talaash web.
// The same numbers drive the UI (maxLength + counters), the API
// validation, and the Mongoose schema, so they can never drift apart.
export const LIMITS = {
  name: 60,
  email: 254,
  passwordMin: 8,
  passwordMax: 72,
  institute: 120,
  degree: 80,
  semester: 20,
  city: 80,
  companyType: 60,
  companyName: 80,
  industry: 60,
  description: 500,
  bio: 500,
  workWanted: 500,
  skill: 40,
  skillsMax: 15,
  avatarUrl: 500,
  postTitle: 120,
  postBody: 3000,
  priceMax: 10000000,
  mediaMax: 10,
  mediaUrl: 500,
  mediaName: 120,
  mediaType: 20,
  comment: 1000,
  message: 2000,
  search: 100,
  aiPayload: 5000,
  rollNumber: 30,
  projectTitle: 80,
  projectDescription: 300,
  projectLink: 300,
  projectsMax: 5,
  internshipOrganization: 80,
  internshipRole: 60,
  internshipDuration: 40,
  internshipsMax: 5,
  affiliationRole: 60,
  affiliationsMax: 5,
} as const;

/** Returns an error message when a trimmed value is over its limit. */
export function textError(label: string, value: string, max: number): string | null {
  if (value.length > max) return `${label} is too long (${max} characters max).`;
  return null;
}

/** Full name: 2-60 characters and must contain at least one letter. */
export function nameError(name: string): string | null {
  if (name.length < 2) return "Please enter your full name (at least 2 characters).";
  if (name.length > LIMITS.name) return `Full name is too long (${LIMITS.name} characters max).`;
  if (!/\p{L}/u.test(name)) return "Full name must contain letters, not only numbers or symbols.";
  return null;
}

const KNOWN_EMAIL_DOMAINS = [
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com",
  "live.com", "msn.com", "aol.com", "proton.me", "protonmail.com",
];
const COMMON_TLDS = new Set([
  "com", "net", "org", "edu", "gov", "io", "co", "me", "info", "biz",
  "pk", "uk", "us", "ae", "sa", "in", "bd", "lk", "np", "de", "fr",
]);

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length][b.length];
}

/**
 * Strict email validation, shared by the UI and every API route.
 * Rejects repeated endings (gmail.com.com, .pk.pk), consecutive dots,
 * leading/trailing dots or hyphens in domain labels, missing TLD,
 * spaces, multiple @, and near-miss provider typos (gmial.com).
 */
export function emailError(rawEmail: string): string | null {
  const email = rawEmail.trim().toLowerCase();
  if (!email) return "Email address is required.";
  if (email.length > LIMITS.email) return `Email address is too long (${LIMITS.email} characters max).`;
  if (/\s/.test(email)) return "Email address cannot contain spaces.";
  const parts = email.split("@");
  if (parts.length !== 2) return "Enter a valid email address with one @.";
  const [local, domain] = parts;
  if (!local || local.length > 64) return "Enter a valid email address.";
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) return "Enter a valid email address.";
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return "Email address cannot start, end, or repeat dots before the @.";
  }
  if (!domain || !domain.includes(".")) {
    return "Enter a valid email address, for example you@university.edu.pk.";
  }
  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) {
    return "The part after @ is not a valid domain. Check for extra dots.";
  }
  const labels = domain.split(".");
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) {
      return "The part after @ is not a valid domain. Check for extra dots or hyphens.";
    }
  }
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return "Enter a valid email address with a proper ending, for example .com or .edu.pk.";
  }
  // TLD allowlist: lookalikes (.cam, .con, .cmo, .comm) and gibberish
  // endings are rejected instead of silently accepted.
  const VALID_TLDS = new Set([
    "com", "net", "org", "edu", "gov", "mil", "int", "io", "co", "me",
    "info", "biz", "app", "dev", "ai", "tech", "site", "online", "store",
    "pk", "uk", "us", "ae", "sa", "in", "bd", "lk", "np", "de", "fr",
    "ca", "au", "nz", "sg", "my", "id", "ph", "vn", "th", "jp", "kr",
    "cn", "hk", "tw", "qa", "kw", "om", "bh", "eg", "za", "ng", "ke",
    "br", "mx", "es", "it", "nl", "se", "no", "dk", "fi", "pl", "tr",
    "ru", "ua", "ch", "be", "at", "ie", "pt", "gr", "cz", "hu", "ro",
    "il", "ir", "iq", "af", "uz", "kz", "az", "ge", "am", "by", "rs",
    "hr", "sk", "si", "lt", "lv", "ee", "is", "lu", "mt", "cy", "eu",
  ]);
  if (!VALID_TLDS.has(tld)) {
    const lookalike = ["cam", "con", "cmo", "ocm", "comm", "vom", "xom", "cm", "om"].includes(tld);
    return lookalike
      ? `".${tld}" is not a valid email ending. Did you mean ".com"?`
      : `".${tld}" is not a valid email ending. Use a proper ending like .com or .edu.pk.`;
  }
  for (let i = 1; i < labels.length; i++) {
    if (labels[i] === labels[i - 1] && COMMON_TLDS.has(labels[i])) {
      return `That email ends with ".${labels[i]}.${labels[i]}". Remove the repeated ending.`;
    }
  }
  if (!KNOWN_EMAIL_DOMAINS.includes(domain)) {
    for (const known of KNOWN_EMAIL_DOMAINS) {
      if (editDistance(domain, known) <= 2) {
        return `Did you mean ${local}@${known}? Check the email address.`;
      }
    }
  }
  return null;
}

export function passwordError(password: string): string | null {
  if (password.length < LIMITS.passwordMin) return `Password must be at least ${LIMITS.passwordMin} characters.`;
  if (password.length > LIMITS.passwordMax) return `Password is too long (${LIMITS.passwordMax} characters max).`;
  return null;
}

/** Validates a skills list; returns cleaned skills or an error message. */
export function cleanSkills(raw: unknown): { skills: string[]; error: string | null } {
  if (raw === undefined || raw === null) return { skills: [], error: null };
  if (!Array.isArray(raw)) return { skills: [], error: "Skills must be a list." };
  const skills = raw
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.trim())
    .filter(Boolean);
  if (skills.length > LIMITS.skillsMax) {
    return { skills: [], error: `Add at most ${LIMITS.skillsMax} skills.` };
  }
  const long = skills.find((s) => s.length > LIMITS.skill);
  if (long) return { skills: [], error: `Each skill can be at most ${LIMITS.skill} characters.` };
  return { skills: [...new Set(skills)], error: null };
}

/** Optional profile text field: trimmed value (or undefined) plus limit check. */
export function optionalText(
  label: string,
  raw: unknown,
  max: number,
): { value: string | undefined; error: string | null } {
  if (raw === undefined || raw === null) return { value: undefined, error: null };
  if (typeof raw !== "string") return { value: undefined, error: `${label} must be text.` };
  const value = raw.trim();
  const error = textError(label, value, max);
  return { value: value || undefined, error };
}

/** Roll number: 3-30 chars, letters/numbers plus - / . separators. */
export function normalizeRollNumber(raw: unknown): string {
  return String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
}
export function rollNumberError(raw: unknown): string | null {
  const roll = normalizeRollNumber(raw);
  if (!roll) return "Enter your roll number exactly as printed on your student card.";
  if (roll.length < 3 || roll.length > LIMITS.rollNumber) return `Roll number must be 3-${LIMITS.rollNumber} characters.`;
  if (!/^[A-Z0-9][A-Z0-9\-\/.]*[A-Z0-9]$/.test(roll) || roll.includes("..") || roll.includes("//") || roll.includes("--")) {
    return "Roll number format is not valid. Use letters, numbers, hyphens or slashes only, for example FA24-BSE-105.";
  }
  if (!/\d/.test(roll)) return "Roll number must contain at least one number.";
  return null;
}

export type StudentProject = { title: string; description: string; link: string | null };
export type StudentInternship = { organization: string; role: string; duration: string };
export type AffiliationInput = { company_id: string; role: string };

/** CGPA is optional; when given it must be a number from 0.00 to 4.00. */
export function cleanCgpa(raw: unknown): { cgpa: number | null; error: string | null } {
  if (raw === undefined || raw === null || raw === "") return { cgpa: null, error: null };
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(value) || value < 0 || value > 4) {
    return { cgpa: null, error: "CGPA must be between 0.00 and 4.00." };
  }
  if (Math.round(value * 100) !== value * 100 && Math.abs(Math.round(value * 100) - value * 100) > 1e-9) {
    return { cgpa: null, error: "CGPA can have at most 2 decimal places, for example 3.50." };
  }
  return { cgpa: Math.round(value * 100) / 100, error: null };
}

function cleanEntryText(label: string, raw: unknown, max: number, required: boolean) {
  if (raw === undefined || raw === null) raw = "";
  if (typeof raw !== "string") return { value: "", error: `${label} must be text.` };
  const value = raw.trim();
  if (required && !value) return { value, error: `${label} is required.` };
  const error = textError(label, value, max);
  return { value, error };
}

/** Up to 5 projects: title + short description, optional http(s) link. */
export function cleanProjects(raw: unknown): { projects: StudentProject[]; error: string | null } {
  if (raw === undefined || raw === null) return { projects: [], error: null };
  if (!Array.isArray(raw)) return { projects: [], error: "Projects must be a list." };
  if (raw.length > LIMITS.projectsMax) return { projects: [], error: `Add at most ${LIMITS.projectsMax} projects.` };
  const projects: StudentProject[] = [];
  for (const item of raw) {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    if (!String(row.title || "").trim() && !String(row.description || "").trim() && !String(row.link || "").trim()) continue;
    const title = cleanEntryText("Project title", row.title, LIMITS.projectTitle, true);
    const description = cleanEntryText("Project description", row.description, LIMITS.projectDescription, true);
    const link = cleanEntryText("Project link", row.link, LIMITS.projectLink, false);
    const error = title.error || description.error || link.error;
    if (error) return { projects: [], error };
    if (link.value) {
      let parsed: URL;
      try { parsed = new URL(link.value); } catch { return { projects: [], error: "Project link must be a valid link, for example https://github.com/you/project." }; }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return { projects: [], error: "Project link must start with https:// or http://." };
      }
    }
    projects.push({ title: title.value, description: description.value, link: link.value || null });
  }
  return { projects, error: null };
}

/** Up to 5 internships: organization + role + duration. */
export function cleanInternships(raw: unknown): { internships: StudentInternship[]; error: string | null } {
  if (raw === undefined || raw === null) return { internships: [], error: null };
  if (!Array.isArray(raw)) return { internships: [], error: "Internships must be a list." };
  if (raw.length > LIMITS.internshipsMax) return { internships: [], error: `Add at most ${LIMITS.internshipsMax} internships.` };
  const internships: StudentInternship[] = [];
  for (const item of raw) {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    if (!String(row.organization || "").trim() && !String(row.role || "").trim() && !String(row.duration || "").trim()) continue;
    const organization = cleanEntryText("Internship organization", row.organization, LIMITS.internshipOrganization, true);
    const role = cleanEntryText("Internship role", row.role, LIMITS.internshipRole, true);
    const duration = cleanEntryText("Internship duration", row.duration, LIMITS.internshipDuration, true);
    const error = organization.error || role.error || duration.error;
    if (error) return { internships: [], error };
    internships.push({ organization: organization.value, role: role.value, duration: duration.value });
  }
  return { internships, error: null };
}

/** Company affiliations: a company page id + your role there. */
export function cleanAffiliations(raw: unknown): { affiliations: AffiliationInput[]; error: string | null } {
  if (raw === undefined || raw === null) return { affiliations: [], error: null };
  if (!Array.isArray(raw)) return { affiliations: [], error: "Company affiliations must be a list." };
  if (raw.length > LIMITS.affiliationsMax) return { affiliations: [], error: `Add at most ${LIMITS.affiliationsMax} companies.` };
  const affiliations: AffiliationInput[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const companyId = String(row.company_id || row.companyId || "").trim();
    if (!companyId && !String(row.role || "").trim()) continue;
    if (!/^[a-f0-9]{24}$/i.test(companyId)) return { affiliations: [], error: "Choose a company from the list." };
    const role = cleanEntryText("Your role at the company", row.role, LIMITS.affiliationRole, true);
    if (role.error) return { affiliations: [], error: role.error };
    if (seen.has(companyId)) return { affiliations: [], error: "That company is already on your profile." };
    seen.add(companyId);
    affiliations.push({ company_id: companyId, role: role.value });
  }
  return { affiliations, error: null };
}
