// Retention helpers shared by server and client. Pure functions only:
// every number shown to a member comes from real records, never invented.

export type ChecklistItem = { key: string; label: string; done: boolean; href: string };

type ProfileLike = {
  role?: string | null;
  avatarUrl?: string | null; avatar_url?: string | null;
  bio?: string | null; description?: string | null;
  city?: string | null;
  skills?: string[] | null;
  institute?: string | null; degree?: string | null; semester?: string | null;
  projects?: unknown[] | null;
  companyName?: string | null; company_name?: string | null;
  companyType?: string | null; company_type?: string | null;
  industry?: string | null;
  workWanted?: string | null; work_wanted?: string | null;
};

/** Onboarding checklist from the profile itself; activity items are added server-side. */
export function profileChecklist(p: ProfileLike): ChecklistItem[] {
  const has = (v: unknown) => Boolean(typeof v === "string" ? v.trim() : v);
  if (p.role === "Client") {
    return [
      { key: "photo", label: "Add your company logo or photo", done: has(p.avatarUrl || p.avatar_url), href: "/profile" },
      { key: "company", label: "Add your company name", done: has(p.companyName || p.company_name), href: "/profile" },
      { key: "type", label: "Choose your business type", done: has(p.companyType || p.company_type), href: "/profile" },
      { key: "industry", label: "Choose your industry", done: has(p.industry), href: "/profile" },
      { key: "description", label: "Write what your business does", done: has(p.description || p.bio), href: "/profile" },
      { key: "city", label: "Add your city", done: has(p.city), href: "/profile" },
    ];
  }
  return [
    { key: "photo", label: "Add a profile photo", done: has(p.avatarUrl || p.avatar_url), href: "/profile" },
    { key: "bio", label: "Write a short intro", done: has(p.bio), href: "/profile" },
    { key: "city", label: "Add your city", done: has(p.city), href: "/profile" },
    { key: "skills", label: "Add at least 3 skills", done: (p.skills?.length || 0) >= 3, href: "/profile" },
    { key: "institute", label: "Add your institute", done: has(p.institute), href: "/profile" },
    { key: "degree", label: "Add your degree and semester", done: has(p.degree) && has(p.semester), href: "/profile" },
    { key: "project", label: "Add a project to your profile", done: (p.projects?.length || 0) > 0, href: "/profile" },
    { key: "work_wanted", label: "Say what work you want", done: has(p.workWanted || p.work_wanted), href: "/profile" },
  ];
}

export function checklistProgress(items: ChecklistItem[]) {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, percent: items.length ? Math.round((done / items.length) * 100) : 0, complete: items.length > 0 && done === items.length };
}

/** Profile-complete badge = every core profile item done. Honest, checkable. */
export function isProfileComplete(p: ProfileLike): boolean {
  return checklistProgress(profileChecklist(p)).complete;
}

/** Calendar day in Pakistan time (UTC+5, no DST), as YYYY-MM-DD. */
export function pkDay(date = new Date()): string {
  return new Date(date.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Consecutive challenge days ending today (or yesterday, so a streak is not "lost" before today's answer). */
export function streakFromDays(days: string[], today = pkDay()): number {
  const set = new Set(days);
  let cursor = set.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export const DAILY_PROMPTS = [
  "Share one thing you built or learned this week, and what you would do differently next time.",
  "Post a small problem you solved recently. What was the trick?",
  "Share a tool, shortcut or resource that saves you time, and who it helps.",
  "Show a work-in-progress screenshot or describe it. What feedback do you want?",
  "Explain one concept from your field in simple words, as if teaching a junior.",
  "Share a mistake you made while learning, and the lesson it taught you.",
  "Post your best recent work and the skills you used to make it.",
  "Ask the community one genuine question about your craft.",
  "Share a before/after: how did your work improve after feedback?",
  "Write about a project idea you want a teammate for. What skills do you need?",
  "Share one habit that is improving your skills, and how you stick to it.",
  "Post a resource (video, article, course) you finished and your honest review.",
  "Describe a real client or class problem and how you would approach it.",
  "Share your portfolio link or best project and ask for one specific review.",
  "What is one skill you are learning now, and what did you practise today?",
  "Share a tip for students starting in your field.",
  "Post about a collaboration that went well. What made it work?",
  "Show how you organise your work: notes, boards, or routine.",
  "Share a small win from today, however small.",
  "Explain how you would price or scope a small project in your field.",
  "Share a design, code or writing decision and why you chose it.",
  "Post a question you wish a senior in your field would answer.",
  "Share what you are building this month and your next milestone.",
  "Write a short tutorial: three steps to do something in your craft.",
  "Share a book, channel or community that helped you, and why.",
  "Describe your dream project and the first step toward it.",
  "Post feedback you gave someone else and what you learned from giving it.",
  "Share how you prepare for an interview, viva or client meeting.",
];

/** Same prompt for everyone on a given PKT day; rotates through the list. */
export function dailyPrompt(day = pkDay()): { id: number; text: string } {
  const epochDays = Math.floor(new Date(`${day}T00:00:00Z`).getTime() / 86400000);
  const id = ((epochDays % DAILY_PROMPTS.length) + DAILY_PROMPTS.length) % DAILY_PROMPTS.length;
  return { id, text: DAILY_PROMPTS[id] };
}
