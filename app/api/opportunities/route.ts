import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Opportunity, OpportunityApplication, OpportunityReport, User } from "@/lib/server/models";
import { ensureAdmin } from "@/lib/server/admin";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeAuthor, toIso } from "@/lib/server/serialize";
import { notify, notifyMatchingStudents } from "@/lib/server/notify";
import { deadlineLabel, eligibilityReasons } from "@/lib/opportunities";
import { scoreOpportunity } from "@/lib/personalize";
import { checklistProgress, profileChecklist } from "@/lib/retention";
import { companyGateResponse, verificationGate } from "@/lib/server/student-verification";
import { rateLimit } from "@/lib/server/rate-limit";
import { sendTemplated } from "@/lib/server/email";
import { applicationReceivedEmail, applicationSentEmail, applicationStatusEmail } from "@/lib/server/email-templates";

/* eslint-disable @typescript-eslint/no-explicit-any */

function serializeOpp(row: any, extra: Record<string, unknown> = {}) {
  const { expired, label } = deadlineLabel(row.deadline);
  return {
    id: String(row._id), type: row.type, title: row.title, description: row.description,
    organization: row.organization || null, deadline: toIso(row.deadline),
    expired, deadline_label: label, fee_pkr: row.feePkr || 0,
    stipend_pkr: row.stipendPkr ?? null, external_url: row.externalUrl || null,
    source_url: row.sourceUrl || null, verified_at: toIso(row.verifiedAt),
    status: row.status, rejection_reason: row.rejectionReason || null,
    eligibility: row.eligibility || { gender: "all" },
    poster: serializeAuthor(row.posterId), created_at: toIso(row.createdAt), ...extra,
  };
}

async function actor() {
  const me = await getAuthUser();
  if (!me) return { me: null, user: null, admin: false };
  await connectDb();
  const user = await User.findById(me.id).lean();
  const admin = user ? await ensureAdmin(user) : false;
  return { me, user, admin };
}

export async function GET(request: Request) {
  try {
    const { me, user, admin } = await actor();
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope") || "public";
    await connectDb();
    const now = new Date();
    let filter: Record<string, unknown> = { status: "approved", deadline: { $gt: now } };
    if (scope === "admin") {
      if (!me) return unauthorized();
      if (!admin) return NextResponse.json({ error: "Admin access only." }, { status: 403 });
      filter = {}; // pending + expired + removed all visible to admin
    } else if (scope === "mine") {
      if (!me) return unauthorized();
      filter = { posterId: me.id };
    }
    if (scope === "applications") {
      if (!me) return unauthorized();
      const myOpps = admin ? null : await Opportunity.find({ posterId: me.id }).select("_id").lean();
      const filterApp = admin ? {} : { opportunityId: { $in: (myOpps || []).map((o: any) => o._id) } };
      const apps = await OpportunityApplication.find(filterApp).sort({ createdAt: -1 }).limit(100)
        .populate("opportunityId", "title type deadline")
        .populate("applicantId", "name role avatarUrl institute degree semester cgpa city skills bio verified studentVerificationMethod studentVerificationStatus").lean();
      // Tracker "viewed": the posting company opening its applicants
      // list marks new applications viewed and tells the student.
      if (!admin) {
        const fresh = apps.filter((a: any) => a.status === "applied");
        for (const a of fresh) {
          await OpportunityApplication.updateOne({ _id: a._id, status: "applied" },
            { status: "viewed", viewedAt: new Date(), $push: { statusHistory: { status: "viewed", at: new Date() } } });
          a.status = "viewed"; a.viewedAt = new Date();
          const title = a.opportunityId?.title || "your opportunity";
          await notify(String(a.applicantId?._id || a.applicantId), "application",
            `Your application for "${title}" was viewed by the company.`, "/opportunities", me.id);
          const applicant = await User.findById(a.applicantId?._id || a.applicantId).select("name email emailVerified banned").lean() as any;
          if (applicant?.email && applicant.emailVerified && !applicant.banned) {
            await sendTemplated(applicant.email, applicationStatusEmail(applicant.name, title, "viewed")).catch(() => undefined);
          }
        }
      }
      const myApps = await OpportunityApplication.find({ applicantId: me.id }).sort({ createdAt: -1 }).limit(50)
        .populate("opportunityId", "title type deadline status organization").lean();
      const shape = (a: any) => ({
        id: String(a._id), status: a.status, cover_note: a.coverNote || null, created_at: toIso(a.createdAt),
        viewed_at: toIso(a.viewedAt), updated_at: toIso(a.updatedAt),
        status_history: (a.statusHistory?.length ? a.statusHistory : [{ status: "applied", at: a.createdAt }])
          .map((h: any) => ({ status: h.status, at: toIso(h.at) })),
        opportunity: a.opportunityId ? { id: String(a.opportunityId._id), title: a.opportunityId.title, type: a.opportunityId.type, deadline: toIso(a.opportunityId.deadline), organization: a.opportunityId.organization || null } : null,
        applicant: a.applicantId && a.applicantId.name ? {
          id: String(a.applicantId._id), name: a.applicantId.name, avatar_url: a.applicantId.avatarUrl || null,
          institute: a.applicantId.institute || null, degree: a.applicantId.degree || null,
          semester: a.applicantId.semester || null, cgpa: a.applicantId.cgpa ?? null,
          city: a.applicantId.city || null, skills: a.applicantId.skills || [], bio: a.applicantId.bio || null,
        } : null,
      });
      return NextResponse.json({ received: apps.map(shape), mine: myApps.map(shape), is_admin: admin });
    }
    const type = url.searchParams.get("type");
    if (type && ["scholarship", "internship", "job", "gig"].includes(type)) filter.type = type;
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); filter.$or = [{ title: rx }, { description: rx }, { organization: rx }]; }
    const cityF = (url.searchParams.get("city") || "").trim().slice(0, 80);
    if (cityF) filter["eligibility.city"] = new RegExp(cityF.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const provF = (url.searchParams.get("province") || "").trim().slice(0, 60);
    if (provF) filter["eligibility.province"] = provF;
    if (url.searchParams.get("free") === "1") filter.feePkr = { $in: [0, null] };
    if (url.searchParams.get("stipend") === "1") filter.stipendPkr = { $gt: 0 };
    const rows = await Opportunity.find(filter).sort({ deadline: 1 }).limit(100)
      .populate("posterId", "name role avatarUrl verified companyName studentVerificationMethod studentVerificationStatus").lean();
    const ids = rows.map((r: any) => r._id);
    const counts = await OpportunityApplication.aggregate([
      { $match: { opportunityId: { $in: ids } } },
      { $group: { _id: "$opportunityId", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c: any) => [String(c._id), c.count]));
    let applied = new Set<string>();
    if (me) {
      const mine = await OpportunityApplication.find({ applicantId: me.id, opportunityId: { $in: ids } }).select("opportunityId status").lean();
      applied = new Set(mine.map((a: any) => String(a.opportunityId)));
    }
    const reports = scope === "admin"
      ? await OpportunityReport.find({ status: "open" }).sort({ createdAt: -1 }).limit(50)
          .populate("opportunityId", "title type status").populate("reporterId", "name email").lean()
      : [];
    const scored = rows.map((row: any) => ({ row, ...scoreOpportunity(row, user) }));
    if (scope === "public" && user?.role === "Student") {
      scored.sort((a, b) => b.score - a.score || new Date(a.row.deadline).getTime() - new Date(b.row.deadline).getTime());
    }
    const checklist = user ? profileChecklist(user as any) : [];
    const progress = checklistProgress(checklist);
    return NextResponse.json({
      opportunities: scored.map(({ row, score, reasons }: any) => serializeOpp(row, {
        match_score: score, match_reasons: reasons,
        applications_count: countMap.get(String(row._id)) || 0,
        applied: applied.has(String(row._id)),
        eligibility_reasons: user ? eligibilityReasons(row.eligibility || {}, user) : [],
        mine: me ? String(row.posterId?._id || row.posterId) === me.id : false,
        saved: Boolean(user && (user.savedOppIds || []).map(String).includes(String(row._id))),
        dismissed: Boolean(user && (user.dismissedOppIds || []).map(String).includes(String(row._id))),
        recommended: score >= 30,
      })),
      reports: reports.map((r: any) => ({
        id: String(r._id), reason: r.reason, created_at: toIso(r.createdAt),
        opportunity: r.opportunityId ? { id: String(r.opportunityId._id), title: r.opportunityId.title, status: r.opportunityId.status } : null,
        reporter: r.reporterId ? { name: r.reporterId.name, email: r.reporterId.email } : null,
      })),
      is_admin: admin,
      prefs: user ? { types: user.oppPrefs?.types || [], keywords: user.oppPrefs?.keywords || "", alerts: Boolean(user.oppPrefs?.alerts), deadline_reminders: user.oppPrefs?.deadlineReminders !== false, whatsapp_reminders: Boolean(user.oppPrefs?.whatsappReminders) } : null,
      profile_prompt: user && !progress.complete ? {
        percent: progress.percent, done: progress.done, total: progress.total,
        next: checklist.find((i) => !i.done) || null,
        missing: checklist.filter((i) => !i.done).map((i) => i.label),
      } : null,
    });
  } catch (error) { return serverError(error, "GET /api/opportunities"); }
}

function cleanUrl(value: unknown): string | null | "invalid" {
  const text = String(value || "").trim();
  if (!text) return null;
  try { const u = new URL(text); return ["http:", "https:"].includes(u.protocol) ? text.slice(0, 500) : "invalid"; }
  catch { return "invalid"; }
}

export async function POST(request: Request) {
  try {
    const { me, user, admin } = await actor();
    if (!me || !user) return unauthorized();
    if (user.banned) return NextResponse.json({ error: "Your account is suspended." }, { status: 403 });
    const body = await readJson(request);
    const action = String(body.action || "create");

    if (action === "save" || action === "dismiss" || action === "prefs") {
      if (action === "prefs") {
        const types = Array.isArray(body.types) ? [...new Set(body.types.filter((t: unknown) => ["scholarship","internship","job","gig"].includes(String(t))))] : [];
        await User.updateOne({ _id: me.id }, { oppPrefs: { types, keywords: String(body.keywords || "").trim().slice(0, 200), alerts: body.alerts === true, deadlineReminders: body.deadline_reminders !== false, whatsappReminders: body.whatsapp_reminders === true } });
        return NextResponse.json({ ok: true, message: "Preferences saved. Alerts use these types and keywords." });
      }
      if (!isValidId(body.opportunity_id)) return NextResponse.json({ error: "Invalid opportunity." }, { status: 400 });
      const field = action === "save" ? "savedOppIds" : "dismissedOppIds";
      const already = ((user as any)[field] || []).map(String).includes(String(body.opportunity_id));
      await User.updateOne({ _id: me.id }, already ? { $pull: { [field]: body.opportunity_id } } : { $addToSet: { [field]: body.opportunity_id } });
      return NextResponse.json({ ok: true, [action === "save" ? "saved" : "dismissed"]: !already });
    }
    if (action === "apply" || action === "report") {
      if (!isValidId(body.opportunity_id)) return NextResponse.json({ error: "Invalid opportunity." }, { status: 400 });
      const opp = await Opportunity.findById(body.opportunity_id);
      if (!opp || opp.status !== "approved") return NextResponse.json({ error: "Opportunity not found." }, { status: 404 });
      if (action === "report") {
        const reason = String(body.reason || "").trim().slice(0, 500);
        if (reason.length < 5) return NextResponse.json({ error: "Write why you are reporting this." }, { status: 400 });
        await OpportunityReport.create({ opportunityId: opp._id, reporterId: me.id, reason });
        return NextResponse.json({ ok: true, message: "Report sent. Talaash will review this opportunity." });
      }
      // Pending card students browse opportunities; applying unlocks on approval.
      const gate = await verificationGate(me.id); if (gate) return gate;
      if (new Date(opp.deadline).getTime() <= Date.now())
        return NextResponse.json({ error: "This opportunity has expired. The deadline has passed." }, { status: 400 });
      if (String(opp.posterId) === me.id)
        return NextResponse.json({ error: "You cannot apply to your own opportunity." }, { status: 400 });
      const reasons = eligibilityReasons(opp.eligibility || {}, user);
      if (reasons.length)
        return NextResponse.json({ error: reasons[0], eligibility_reasons: reasons }, { status: 403 });
      try {
        await OpportunityApplication.create({
          opportunityId: opp._id, applicantId: me.id,
          coverNote: String(body.cover_note || "").trim().slice(0, 1000),
          statusHistory: [{ status: "applied", at: new Date() }],
        });
      } catch (e: any) {
        if (e?.code === 11000) return NextResponse.json({ error: "You have already applied to this opportunity." }, { status: 409 });
        throw e;
      }
      await notify(String(opp.posterId), "application", `${user.name} applied to "${opp.title}". Their Talaash profile is their CV.`, "/opportunities", me.id);
      const poster = await User.findById(opp.posterId).select("name companyName email emailVerified banned").lean() as any;
      if (poster?.email && poster.emailVerified && !poster.banned) {
        await sendTemplated(poster.email, applicationReceivedEmail(poster.companyName || poster.name, user.name || "A student", opp.title)).catch(() => undefined);
      }
      if (user.email && user.emailVerified && !user.banned) {
        await sendTemplated(user.email, applicationSentEmail(user.name, opp.title)).catch(() => undefined);
      }
      return NextResponse.json({ ok: true, message: "Applied. Your Talaash profile was sent as your CV." });
    }

    // Create: Client (company) or Admin only. Students cannot post opportunities.
    if (!admin && user.role !== "Client")
      return NextResponse.json({ error: "Only company accounts can post opportunities." }, { status: 403 });
    if (!admin) { const gate = companyGateResponse(user); if (gate) return gate; }
    const limited = rateLimit(`opp:${me.id}`, 10, 60 * 60 * 1000);
    if (limited) return limited;
    const type = String(body.type || "");
    if (!["scholarship", "internship", "job", "gig"].includes(type))
      return NextResponse.json({ error: "Choose scholarship, internship, job or gig." }, { status: 400 });
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    if (title.length < 5 || title.length > 120) return NextResponse.json({ error: "Title must be 5–120 characters." }, { status: 400 });
    if (description.length < 20 || description.length > 3000) return NextResponse.json({ error: "Description must be 20–3000 characters." }, { status: 400 });
    const deadline = new Date(String(body.deadline || ""));
    if (Number.isNaN(deadline.getTime())) return NextResponse.json({ error: "Deadline date is required." }, { status: 400 });
    if (deadline.getTime() <= Date.now()) return NextResponse.json({ error: "Deadline must be in the future." }, { status: 400 });
    const fee = Number(body.fee_pkr || 0);
    if (!Number.isFinite(fee) || fee < 0) return NextResponse.json({ error: "Fee cannot be negative." }, { status: 400 });
    if ((type === "internship" || type === "scholarship") && fee > 0)
      return NextResponse.json({ error: "Internships and scholarships on Talaash must be free. A fee is not allowed — never pay for an internship." }, { status: 400 });
    const externalUrl = cleanUrl(body.external_url);
    const sourceUrl = cleanUrl(body.source_url);
    if (externalUrl === "invalid" || sourceUrl === "invalid")
      return NextResponse.json({ error: "Links must start with http:// or https://." }, { status: 400 });
    const e = body.eligibility || {};
    const minCgpa = e.min_cgpa === "" || e.min_cgpa == null ? undefined : Number(e.min_cgpa);
    if (minCgpa !== undefined && (!Number.isFinite(minCgpa) || minCgpa < 0 || minCgpa > 4))
      return NextResponse.json({ error: "Minimum CGPA must be between 0 and 4." }, { status: 400 });
    const numOrUndef = (v: unknown) => (v === "" || v == null ? undefined : Number(v));
    const minSem = numOrUndef(e.min_semester), maxSem = numOrUndef(e.max_semester);
    if ((minSem !== undefined && (minSem < 1 || minSem > 12)) || (maxSem !== undefined && (maxSem < 1 || maxSem > 12)))
      return NextResponse.json({ error: "Semester must be between 1 and 12." }, { status: 400 });

    // Fake protection: a company's first posts wait for admin approval.
    // Trusted = admin, or company with an already-approved opportunity.
    let status = "pending";
    if (admin) status = "approved";
    else {
      const approvedBefore = await Opportunity.countDocuments({ posterId: me.id, status: "approved" });
      if (approvedBefore >= 2) status = "approved";
    }
    const opp = await Opportunity.create({
      posterId: me.id, type, title, description, deadline, feePkr: fee,
      organization: String(body.organization || user.companyName || "").trim().slice(0, 120) || undefined,
      stipendPkr: body.stipend_pkr === "" || body.stipend_pkr == null ? undefined : Math.max(0, Number(body.stipend_pkr) || 0),
      externalUrl: externalUrl || undefined, sourceUrl: sourceUrl || undefined,
      verifiedAt: admin && sourceUrl ? new Date() : undefined,
      status,
      eligibility: {
        gender: ["all", "female", "male"].includes(e.gender) ? e.gender : "all",
        province: String(e.province || "").trim().slice(0, 60) || undefined,
        city: String(e.city || "").trim().slice(0, 80) || undefined,
        minCgpa, degree: String(e.degree || "").trim().slice(0, 60) || undefined,
        minSemester: minSem, maxSemester: maxSem,
      },
    });
    if (status === "approved") await notifyMatchingStudents(opp);
    return NextResponse.json({
      ok: true, status,
      message: status === "approved" ? "Opportunity is live." : "Submitted. Talaash will review it before it goes public.",
      opportunity: serializeOpp(opp.toObject()),
    });
  } catch (error) { return serverError(error, "POST /api/opportunities"); }
}

export async function PATCH(request: Request) {
  try {
    const { me, admin } = await actor();
    if (!me) return unauthorized();
    const body = await readJson(request);
    // Company updates an application's status.
    if (body.application_id) {
      if (!isValidId(body.application_id)) return NextResponse.json({ error: "Invalid application." }, { status: 400 });
      const app = await OpportunityApplication.findById(body.application_id).populate("opportunityId", "posterId title");
      if (!app) return NextResponse.json({ error: "Application not found." }, { status: 404 });
      if (!admin && String((app.opportunityId as any).posterId) !== me.id)
        return NextResponse.json({ error: "Only the posting company can update this application." }, { status: 403 });
      const next = String(body.application_status || "");
      if (!["shortlisted", "rejected", "accepted"].includes(next))
        return NextResponse.json({ error: "Choose shortlisted, rejected or accepted." }, { status: 400 });
      app.status = next;
      app.statusHistory = [...(app.statusHistory || []), { status: next, at: new Date() }];
      await app.save();
      await notify(String(app.applicantId), "application", `Your application for "${(app.opportunityId as any).title}" is now ${next}.`, "/opportunities", me.id);
      const applicant = await User.findById(app.applicantId).select("name email emailVerified banned").lean() as any;
      if (applicant?.email && applicant.emailVerified && !applicant.banned) {
        await sendTemplated(applicant.email, applicationStatusEmail(applicant.name, (app.opportunityId as any).title, next)).catch(() => undefined);
      }
      return NextResponse.json({ ok: true, status: next });
    }
    if (!admin) return NextResponse.json({ error: "Admin access only." }, { status: 403 });
    if (body.report_id) {
      await OpportunityReport.findByIdAndUpdate(body.report_id, { status: "resolved" });
      return NextResponse.json({ ok: true });
    }
    if (!isValidId(body.opportunity_id)) return NextResponse.json({ error: "Invalid opportunity." }, { status: 400 });
    const opp = await Opportunity.findById(body.opportunity_id);
    if (!opp) return NextResponse.json({ error: "Opportunity not found." }, { status: 404 });
    const decision = String(body.decision || "");
    if (decision === "ban_poster") {
      await User.findByIdAndUpdate(opp.posterId, { banned: true });
      opp.status = "removed"; await opp.save();
      return NextResponse.json({ ok: true, status: "removed", poster_banned: true });
    }
    if (!["approved", "rejected", "removed"].includes(decision))
      return NextResponse.json({ error: "Choose approved, rejected or removed." }, { status: 400 });
    const reason = String(body.reason || "").trim().slice(0, 500);
    if (decision !== "approved" && reason.length < 3)
      return NextResponse.json({ error: "Write a short reason." }, { status: 400 });
    opp.status = decision;
    opp.rejectionReason = decision === "approved" ? undefined : reason;
    if (decision === "approved" && opp.sourceUrl) opp.verifiedAt = new Date();
    await opp.save();
    await notify(String(opp.posterId), "opportunity",
      decision === "approved" ? `Your opportunity "${opp.title}" is approved and live.` : `Your opportunity "${opp.title}" was ${decision}: ${reason}`,
      "/opportunities", me.id);
    if (decision === "approved") await notifyMatchingStudents(opp);
    return NextResponse.json({ ok: true, status: decision });
  } catch (error) { return serverError(error, "PATCH /api/opportunities"); }
}
