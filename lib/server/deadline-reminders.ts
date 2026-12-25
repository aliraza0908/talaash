import { DeadlineReminder, Notification, Opportunity, OpportunityApplication, User } from "./models";
import { reminderWindow, scoreOpportunity, whatsappReminderLink } from "@/lib/personalize";
import { sendTemplated } from "./email";
import { deadlineReminderEmail } from "./email-templates";

/**
 * Deadline reminders (professional retention): 2 days and 1 day before
 * an opportunity closes, remind students who saved it or whose field /
 * semester / university it matches — in-app always, email when verified.
 * WhatsApp is never sent by Talaash: members who opt in get a wa.me
 * self-reminder link inside the email. Deduped per user/opportunity/
 * window. Rides the daily cleanup cron. Never throws.
 */
export async function sendDeadlineReminders(now = new Date()) {
  try {
    const horizon = new Date(now.getTime() + 48 * 3600 * 1000);
    const opps = await Opportunity.find({ status: "approved", deadline: { $gt: now, $lte: horizon } })
      .select("title type description organization deadline eligibility posterId").limit(100).lean() as any[];
    if (!opps.length) return { opportunities: 0, reminded: 0, emailed: 0 };

    const students = await User.find({ role: "Student", banned: { $ne: true }, "oppPrefs.deadlineReminders": { $ne: false } })
      .select("name email emailVerified institute degree semester city province gender cgpa skills oppPrefs savedOppIds dismissedOppIds phone")
      .limit(1000).lean() as any[];
    if (!students.length) return { opportunities: opps.length, reminded: 0, emailed: 0 };

    const appliedRows = await OpportunityApplication.find({ opportunityId: { $in: opps.map((o) => o._id) } })
      .select("opportunityId applicantId").lean() as any[];
    const applied = new Set(appliedRows.map((r) => `${r.applicantId}:${r.opportunityId}`));
    const sentRows = await DeadlineReminder.find({ opportunityId: { $in: opps.map((o) => o._id) } })
      .select("userId opportunityId windowDays").lean() as any[];
    const already = new Set(sentRows.map((r) => `${r.userId}:${r.opportunityId}:${r.windowDays}`));

    type Job = { student: any; opp: any; windowDays: 1 | 2 };
    const jobs: Job[] = [];
    for (const opp of opps) {
      const windowDays = reminderWindow(opp.deadline, now);
      if (!windowDays) continue;
      for (const student of students) {
        const key = `${student._id}:${opp._id}`;
        if (applied.has(key) || already.has(`${key}:${windowDays}`)) continue;
        if (String(opp.posterId) === String(student._id)) continue;
        const dismissed = (student.dismissedOppIds || []).map(String).includes(String(opp._id));
        if (dismissed) continue;
        const saved = (student.savedOppIds || []).map(String).includes(String(opp._id));
        const { score } = scoreOpportunity(opp, { ...student, role: "Student" });
        if (!saved && score < 45) continue; // eligible + field/semester/university fit
        jobs.push({ student, opp, windowDays });
      }
    }
    if (!jobs.length) return { opportunities: opps.length, reminded: 0, emailed: 0 };

    // Claim dedupe rows first; unique index makes concurrent runs safe.
    const claimed: Job[] = [];
    for (const job of jobs.slice(0, 400)) {
      try {
        await DeadlineReminder.create({ userId: job.student._id, opportunityId: job.opp._id, windowDays: job.windowDays });
        claimed.push(job);
      } catch { /* already reminded */ }
    }
    if (!claimed.length) return { opportunities: opps.length, reminded: 0, emailed: 0 };

    await Notification.insertMany(claimed.map(({ student, opp, windowDays }) => ({
      userId: student._id, type: "deadline_reminder",
      text: windowDays === 1
        ? `Last day: "${opp.title}" closes tomorrow. Apply with your profile.`
        : `"${opp.title}" closes in 2 days. Apply with your profile.`,
      link: "/opportunities",
    })), { ordered: false }).catch(() => {});

    const emailJobs = claimed.filter(({ student }) => student.email && student.emailVerified).slice(0, 80);
    const results = await Promise.allSettled(emailJobs.map(({ student, opp, windowDays }) =>
      sendTemplated(student.email, deadlineReminderEmail(
        student.name || null, opp.title, opp.type, opp.deadline, windowDays,
        student.oppPrefs?.whatsappReminders ? whatsappReminderLink(opp.title, opp.deadline) : null,
      ))));
    return {
      opportunities: opps.length, reminded: claimed.length,
      emailed: results.filter((r) => r.status === "fulfilled" && (r.value as any)?.sent).length,
    };
  } catch (error) {
    console.error("[deadline-reminders] failed", error);
    return { opportunities: 0, reminded: 0, emailed: 0 };
  }
}
