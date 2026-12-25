// Skill matching for the feed: a gig/project/request matches a student
// when the skills it asks for (post.skills) overlap the student's skills,
// or when a student skill is named in its title/description. The matched
// skill names are the honest reason shown in the UI — no invented score.

type AnyPost = {
  postType?: string;
  title?: string | null;
  body?: string;
  skills?: string[];
} | null | undefined;

export function matchedSkills(post: AnyPost, viewerSkills: string[]): string[] {
  if (!post || !viewerSkills.length) return [];
  if (!["gig", "project", "request"].includes(String(post.postType || "post"))) return [];
  const wanted = new Set((post.skills || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  const text = `${post.title || ""} ${post.body || ""}`.toLowerCase();
  const matched: string[] = [];
  for (const skill of viewerSkills) {
    const name = String(skill || "").trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    // Word-ish boundary so "Java" does not match "JavaScript" in text,
    // while exact skill tags always count.
    const inText = new RegExp(`(^|[^a-z0-9+#.])${lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9+#.]|$)`).test(text);
    if (wanted.has(lower) || inText) matched.push(name);
  }
  return [...new Set(matched)].slice(0, 5);
}

export function matchReason(matched: string[]): string | null {
  if (!matched.length) return null;
  return `Matches your skills: ${matched.join(", ")}`;
}
