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

export function emailError(email: string): string | null {
  if (!email) return "Email address is required.";
  if (email.length > LIMITS.email) return `Email address is too long (${LIMITS.email} characters max).`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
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
