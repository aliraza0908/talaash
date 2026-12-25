import { Notification, User } from "./models";
import { RetentionSettings } from "./retention-models";
import { sendEmail } from "./email";
import { matchedSkills } from "./match";
import { eligibilityReasons, type Eligibility } from "@/lib/opportunities";

// Instant alerts for newly live opportunities/gigs that genuinely match a
// member (eligibility met and/or a profile skill named), respecting each
// member's instant-matched preference. Members who chose a daily/weekly
// email digest still get the in-app note now; only the email waits for
// their digest. Never throws: publishing must not fail on notifications.

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string),
  );
}

const MAX_RECIPIENTS = 200;

export async function notifyMatchedMembers(opts: {
  authorId: string;
  title: string;
  body: string;
  skills?: string[];
  eligibility?: Eligibility | null;
  kindLabel: string; // e.g. "internship opportunity" or "gig"
  link: string;
}): Promise<{ notified: number; emailed: number }> {
  try {
    const candidates = await User.find({
      _id: { $ne: opts.authorId },
      role: "Student",
      emailVerified: { $ne: null },
      banned: { $ne: true },
      studentVerificationStatus: { $nin: ["pending", "rejected"] },
    })
      .select("name email skills gender province city cgpa degree semester")
      .limit(1000)
      .lean();
    const matched = (candidates as Record<string, any>[]).filter((user) => {
      const skillHits = matchedSkills(
        { postType: "gig", title: opts.title, body: opts.body, skills: opts.skills || [] },
        Array.isArray(user.skills) ? user.skills : [],
      );
      if (opts.eligibility) {
        // Opportunity: must be eligible, and either a skill is named or
        // eligibility itself is specific enough to be a real match.
        if (eligibilityReasons(opts.eligibility, user).length) return false;
        const specific = Boolean(opts.eligibility.province || opts.eligibility.city
          || opts.eligibility.degree || opts.eligibility.minCgpa != null
          || (opts.eligibility.gender && opts.eligibility.gender !== "all"));
        return skillHits.length > 0 || specific;
      }
      return skillHits.length > 0;
    }).slice(0, MAX_RECIPIENTS);
    if (!matched.length) return { notified: 0, emailed: 0 };

    const settingsRows = await RetentionSettings.find({
      userId: { $in: matched.map((u) => u._id) },
    }).select("userId instantMatched emailDigest").lean();
    const settingsByUser = new Map(
      (settingsRows as Record<string, any>[]).map((r) => [String(r.userId), r]),
    );
    let recipients = matched.filter(
      (u) => settingsByUser.get(String(u._id))?.instantMatched !== false,
    );
    if (!recipients.length) return { notified: 0, emailed: 0 };
    // Followers of the author already got a client-post notification for
    // this same link; do not notify them twice for one publish.
    const alreadyNotified = await Notification.find({
      userId: { $in: recipients.map((u) => u._id) },
      link: opts.link,
      createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
    }).select("userId").lean();
    const alreadyIds = new Set(alreadyNotified.map((n: Record<string, any>) => String(n.userId)));
    recipients = recipients.filter((u) => !alreadyIds.has(String(u._id)));
    if (!recipients.length) return { notified: 0, emailed: 0 };

    const text = `New ${opts.kindLabel} that matches you: ${opts.title}`;
    await Notification.insertMany(
      recipients.map((u) => ({
        userId: u._id, actorId: opts.authorId, type: "matched_opportunity", text, link: opts.link,
      })),
      { ordered: false },
    ).catch((error) => console.error("[retention] matched insert failed", error));

    // Instant email only for members who did not choose a digest/off.
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
    const emailTargets = recipients.filter((u) => {
      const digest = settingsByUser.get(String(u._id))?.emailDigest || "daily";
      return digest === "instant" && u.email;
    });
    const results = await Promise.allSettled(
      emailTargets.map((u) => sendEmail(
        u.email,
        `New ${opts.kindLabel} matching you on Talaash`,
        `<div style="font-family:sans-serif"><h2>${escapeHtml(opts.title)}</h2><p>A new ${escapeHtml(opts.kindLabel)} on Talaash matches your profile.</p><p><a href="${site}${opts.link}">Open it on Talaash</a></p><p style="color:#666;font-size:12px">You can change matched-opportunity alerts and email digest in your feed settings on Talaash.</p></div>`,
      )),
    );
    const emailed = results.filter(
      (r) => r.status === "fulfilled" && (r.value as { sent?: boolean })?.sent,
    ).length;
    return { notified: recipients.length, emailed };
  } catch (error) {
    console.error("[retention] notifyMatchedMembers failed", error);
    return { notified: 0, emailed: 0 };
  }
}

/**
 * Send due daily email digests, summarising real unread in-app
 * notifications since the last digest. Weekly members are covered by the
 * existing /api/cron/weekly-digest (matching opportunities), so they are
 * deliberately not emailed twice. Runs inside the daily cleanup cron
 * (Vercel cron slots are limited). Returns counts for the cron response.
 */
export async function sendDueDigests(now = new Date()) {
  const due = await RetentionSettings.find({ emailDigest: "daily" }).limit(500).lean();
  let sent = 0;
  let skippedEmpty = 0;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
  for (const row of due as Record<string, any>[]) {
    const since = row.lastDigestAt
      ? new Date(row.lastDigestAt)
      : new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const notes = await Notification.find({
      userId: row.userId, read: false, createdAt: { $gt: since },
    }).sort({ createdAt: -1 }).limit(10).lean();
    if (!notes.length) { skippedEmpty += 1; continue; }
    const user: any = await User.findById(row.userId).select("name email emailVerified banned").lean();
    if (!user?.email || !user.emailVerified || user.banned) continue;
    const items = (notes as Record<string, any>[])
      .map((n) => `<li>${escapeHtml(String(n.text || "Update on Talaash"))}</li>`)
      .join("");
    const result = await sendEmail(
      user.email,
      `Your Talaash ${row.emailDigest} digest: ${notes.length} update${notes.length === 1 ? "" : "s"}`,
      `<div style="font-family:sans-serif"><h2>Your Talaash digest</h2><ul>${items}</ul><p><a href="${site}/feed">Open Talaash</a></p><p style="color:#666;font-size:12px">Change digest frequency in your feed settings on Talaash.</p></div>`,
    );
    if (result.sent) {
      sent += 1;
      await RetentionSettings.updateOne({ _id: row._id }, { lastDigestAt: now });
    }
  }
  return { due: due.length, sent, skipped_empty: skippedEmpty };
}
