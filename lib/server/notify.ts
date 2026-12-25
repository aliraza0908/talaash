import mongoose from "mongoose";
import { Follow, Notification, User } from "./models";
import { sendEmail } from "./email";
import { RetentionSettings } from "./retention-models";

/**
 * Create an in-app notification. Never throws: a failed notification must not
 * fail the like/comment/message that triggered it. Assumes connectDb() has
 * already run in the calling route.
 */
export async function notify(
  userId: string | null | undefined,
  type: string,
  text: string,
  link: string,
  actorId?: string | null,
) {
  if (!userId) return;
  try {
    await Notification.create({
      userId,
      type,
      text,
      link,
      ...(actorId ? { actorId } : {}),
    });
  } catch (error) {
    console.error("[notify] failed to create notification", error);
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string),
  );
}

/**
 * A Client published something: notify every follower in-app and by
 * email. Never throws — publishing must not fail because a
 * notification or an email did. Assumes connectDb() already ran.
 */
export async function notifyFollowersOfClientPost(opts: {
  clientId: string;
  clientLabel: string;
  postType: string;
  title: string;
  link: string;
}) {
  try {
    const follows = await Follow.find({ followingId: opts.clientId, muted: { $ne: true } })
      .select("followerId")
      .lean();
    const followerIds = follows
      .map((row: { followerId: unknown }) => String(row.followerId))
      .filter((id: string) => id && id !== opts.clientId);
    if (followerIds.length === 0) return { notified: 0, emailed: 0 };
    // Throttle: max 3 client-post notifications per follower per day from
    // the same author; the 4th becomes one digest note, then silence.
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const todays = await Notification.aggregate([
      { $match: { userId: { $in: followerIds.map((id: string) => new mongoose.Types.ObjectId(id)) }, actorId: new mongoose.Types.ObjectId(opts.clientId), type: { $in: ["client_post", "client_digest"] }, createdAt: { $gte: dayStart } } },
      { $group: { _id: "$userId", n: { $sum: 1 } } },
    ]).catch(() => []);
    const counts = new Map(todays.map((r: any) => [String(r._id), r.n]));
    const allowed = followerIds.filter((id: string) => (counts.get(id) || 0) < 3);
    const digestIds = followerIds.filter((id: string) => (counts.get(id) || 0) === 3);
    if (digestIds.length) {
      await Notification.insertMany(digestIds.map((userId: string) => ({
        userId, actorId: opts.clientId, type: "client_digest",
        text: `${opts.clientLabel} published more updates today. Open their page to see them all.`,
        link: "/network",
      })), { ordered: false }).catch(() => {});
    }
    if (allowed.length === 0) return { notified: digestIds.length, emailed: 0 };

    const kind =
      opts.postType === "gig"
        ? "a new gig"
        : opts.postType === "project"
          ? "a new project"
          : opts.postType === "request"
            ? "a new request"
            : "a new post";
    const text = opts.title
      ? `${opts.clientLabel} published ${kind}: ${opts.title}`
      : `${opts.clientLabel} published ${kind}.`;

    await Notification.insertMany(
      allowed.map((userId: string) => ({
        userId,
        actorId: opts.clientId,
        type: "client_post",
        text,
        link: opts.link,
      })),
      { ordered: false },
    ).catch((error) => console.error("[notify] follower insert failed", error));

    // Email too, best-effort. Resend free tier is 100/day, so a very
    // large follower list can outrun it; in-app is the reliable copy.
    const followers = await User.find({
      _id: { $in: allowed },
      emailVerified: { $ne: null },
      banned: { $ne: true },
    })
      .select("email name")
      .lean();
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
    const results = await Promise.allSettled(
      followers.map((follower: { email?: string }) =>
        follower.email
          ? sendEmail(
              follower.email,
              `${opts.clientLabel} published ${kind} on Talaash`,
              `<div style="font-family:sans-serif"><h2>${escapeHtml(opts.clientLabel)} published ${kind}</h2>${opts.title ? `<p><strong>${escapeHtml(opts.title)}</strong></p>` : ""}<p>You follow this client on Talaash, so here is the update first.</p><p><a href="${site}${opts.link}">Open it on Talaash</a></p></div>`,
            )
          : Promise.resolve({ sent: false }),
      ),
    );
    const emailed = results.filter(
      (r) => r.status === "fulfilled" && (r.value as { sent?: boolean })?.sent,
    ).length;
    return { notified: allowed.length + digestIds.length, emailed };
  } catch (error) {
    console.error("[notify] notifyFollowersOfClientPost failed", error);
    return { notified: 0, emailed: 0 };
  }
}

/** New approved opportunity: notify students whose skills appear in it. */
export async function notifyMatchingStudents(opp: { title: string; description: string; type: string; posterId?: unknown }) {
  try {
    const text = `${opp.title} ${opp.description}`.toLowerCase();
    const students = await User.find({ role: "Student", banned: { $ne: true } })
      .select("email name skills emailVerified oppPrefs").limit(500).lean();
    // Skill match OR the member's own opportunity alert preferences
    // (types/keywords with alerts on).
    const skillMatched = students.filter((s: any) => (s.skills || []).some((sk: string) => sk && text.includes(String(sk).toLowerCase()))
      || (s.oppPrefs?.alerts && ((s.oppPrefs.types || []).includes(opp.type)
        || String(s.oppPrefs.keywords || "").toLowerCase().split(/[, ]+/).filter(Boolean).some((k: string) => text.includes(k)))));
    if (!skillMatched.length) return { notified: 0, emailed: 0 };
    // Respect each member's notification preferences: instant-matched off
    // means no alert at all; digest members get the in-app note now and
    // the email inside their digest, not an instant email.
    const prefRows = await RetentionSettings.find({ userId: { $in: skillMatched.map((s: any) => s._id) } })
      .select("userId instantMatched emailDigest").lean().catch(() => []);
    const prefs = new Map((prefRows as any[]).map((r) => [String(r.userId), r]));
    const matched = skillMatched.filter((s: any) => prefs.get(String(s._id))?.instantMatched !== false);
    if (!matched.length) return { notified: 0, emailed: 0 };
    await Notification.insertMany(matched.map((s: any) => ({
      userId: s._id, type: "opportunity_match",
      text: `New ${opp.type} matching your skills: ${opp.title}`,
      link: "/opportunities",
    })), { ordered: false }).catch(() => {});
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
    const results = await Promise.allSettled(matched.filter((s: any) => s.email && s.emailVerified && (prefs.get(String(s._id))?.emailDigest || "daily") === "instant").slice(0, 80).map((s: any) =>
      sendEmail(s.email, `New ${opp.type} matching your skills on Talaash`,
        `<div style="font-family:sans-serif"><h2>${escapeHtml(opp.title)}</h2><p>A new ${escapeHtml(opp.type)} matching your skills is live on Talaash. Check the deadline and eligibility, then apply with your profile.</p><p><a href="${site}/opportunities">Open opportunities</a></p></div>`)));
    return { notified: matched.length, emailed: results.filter((r) => r.status === "fulfilled" && (r.value as any)?.sent).length };
  } catch (e) { console.error("[notify] matching failed", e); return { notified: 0, emailed: 0 }; }
}
