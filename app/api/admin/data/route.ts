import { NextResponse } from "next/server";
import mongoose from "mongoose";
import {
  Application,
  Connection,
  Conversation,
  EscrowOrder,
  Follow,
  Message,
  Opportunity,
  OpportunityApplication,
  OpportunityReport,
  Post,
  Report,
  User,
} from "@/lib/server/models";
import { AdminAuditLog, auditAdmin, requireAdmin, requirePermission } from "@/lib/server/admin-audit";
import { serverError } from "@/lib/server/http";
import { isValidId, toIso } from "@/lib/server/serialize";

// Admin data center (read-only). One endpoint, sectioned:
//   GET /api/admin/data?section=overview|users|user|applications|
//                       opportunities|content|audit
// Filters: q (search), role, status, institute, type; limit/offset.
// Admin-only via the shared live-DB gate; every view is audit-logged
// (section + filter names + q length only, never the raw search text).
// Student-card URLs and message bodies are NEVER returned here: cards
// stay behind /api/admin/student-card, messages are counts only.

export const dynamic = "force-dynamic";

type Row = Record<string, any>;

const USER_SELECT =
  "name email phone showPhone username role institute degree semester city province gender " +
  "skills cgpa companyName companyType industry verified emailVerified banned companyStatus " +
  "studentVerificationMethod studentVerificationStatus rollNumber studentCardUploadId " +
  "studentCardSubmittedAt lastActiveAt createdAt";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clampInt(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value || "", 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/** Group-count helper: Map<string id, number> for `field` in `ids`. */
async function countBy(model: any, field: string, ids: unknown[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!ids.length) return map;
  const rows = await model.aggregate([
    { $match: { [field]: { $in: ids } } },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  ]);
  for (const row of rows) map.set(String(row._id), row.count);
  return map;
}

async function groupCounts(model: any, field: string, match: Row = {}): Promise<Record<string, number>> {
  const rows = await model.aggregate([
    ...(Object.keys(match).length ? [{ $match: match }] : []),
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  ]);
  const out: Record<string, number> = {};
  for (const row of rows) out[String(row._id ?? "unknown")] = row.count;
  return out;
}

function serializeUser(row: Row, counts?: Row) {
  return {
    id: String(row._id),
    name: row.name,
    email: row.email,
    phone: row.phone || null,
    show_phone: Boolean(row.showPhone),
    username: row.username || null,
    role: row.role,
    institute: row.institute || null,
    degree: row.degree || null,
    semester: row.semester || null,
    city: row.city || null,
    province: row.province || null,
    gender: row.gender || null,
    skills: row.skills || [],
    cgpa: row.cgpa ?? null,
    company_name: row.companyName || null,
    company_type: row.companyType || null,
    industry: row.industry || null,
    verified: Boolean(row.verified),
    email_verified: Boolean(row.emailVerified),
    banned: Boolean(row.banned),
    company_status: row.companyStatus || "not_required",
    student_verification_method: row.studentVerificationMethod || null,
    student_verification_status: row.studentVerificationStatus || "not_required",
    roll_number: row.rollNumber || null,
    // Existence only — the card image itself is served solely by
    // /api/admin/student-card after its own admin check.
    has_student_card: Boolean(row.studentCardUploadId),
    student_card_submitted_at: toIso(row.studentCardSubmittedAt),
    last_active_at: toIso(row.lastActiveAt),
    created_at: toIso(row.createdAt),
    ...(counts ? { counts } : {}),
  };
}

async function userCounts(ids: unknown[]) {
  const [posts, postApps, oppApps, messages] = await Promise.all([
    countBy(Post, "authorId", ids),
    countBy(Application, "applicantId", ids),
    countBy(OpportunityApplication, "applicantId", ids),
    countBy(Message, "senderId", ids),
  ]);
  return (id: string) => ({
    posts: posts.get(id) || 0,
    applications: (postApps.get(id) || 0) + (oppApps.get(id) || 0),
    post_applications: postApps.get(id) || 0,
    opportunity_applications: oppApps.get(id) || 0,
    messages_sent: messages.get(id) || 0,
  });
}

async function overviewSection() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const [
    users, byRole, banned, verified, emailVerified, pendingCards, pendingCompanies,
    postsByType, opportunitiesByStatus, opportunitiesByType,
    postApplications, oppApplications, messages, escrowByStatus, escrowAmounts,
    openReports, openOppReports, connections, follows,
    signups7d, signups30d, topInstitutes, topSkills,
  ] = await Promise.all([
    User.countDocuments({}),
    groupCounts(User, "role"),
    User.countDocuments({ banned: true }),
    User.countDocuments({ verified: true }),
    User.countDocuments({ emailVerified: { $ne: null } }),
    User.countDocuments({ studentVerificationMethod: "card", studentVerificationStatus: "pending" }),
    User.countDocuments({ role: "Client", companyStatus: "pending" }),
    groupCounts(Post, "postType"),
    groupCounts(Opportunity, "status"),
    groupCounts(Opportunity, "type"),
    Application.countDocuments({}),
    OpportunityApplication.countDocuments({}),
    Message.countDocuments({}),
    groupCounts(EscrowOrder, "status"),
    EscrowOrder.aggregate([{ $group: { _id: "$status", total: { $sum: "$amountPkr" } } }]),
    Report.countDocuments({ status: "open" }),
    OpportunityReport.countDocuments({ status: "open" }),
    Connection.countDocuments({ status: "accepted" }),
    Follow.countDocuments({}),
    User.countDocuments({ createdAt: { $gte: new Date(now - 7 * day) } }),
    User.countDocuments({ createdAt: { $gte: new Date(now - 30 * day) } }),
    User.aggregate([
      { $match: { institute: { $type: "string", $ne: "" } } },
      { $group: { _id: "$institute", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    User.aggregate([
      { $unwind: "$skills" },
      { $group: { _id: "$skills", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]),
  ]);
  const escrowAmountByStatus: Record<string, number> = {};
  for (const row of escrowAmounts) escrowAmountByStatus[String(row._id)] = row.total;
  return {
    users: {
      total: users, by_role: byRole, banned, verified, email_verified: emailVerified,
      pending_student_cards: pendingCards, pending_companies: pendingCompanies,
      signups_7d: signups7d, signups_30d: signups30d,
    },
    posts: { total: Object.values(postsByType).reduce((a, b) => a + b, 0), by_type: postsByType },
    opportunities: {
      total: Object.values(opportunitiesByStatus).reduce((a, b) => a + b, 0),
      by_status: opportunitiesByStatus, by_type: opportunitiesByType,
    },
    applications: { total: postApplications + oppApplications, post: postApplications, opportunity: oppApplications },
    messages: { total: messages },
    escrow: { by_status: escrowByStatus, amount_pkr_by_status: escrowAmountByStatus },
    reports: { open: openReports + openOppReports, posts_users: openReports, opportunities: openOppReports },
    connections, follows,
    top_institutes: topInstitutes.map((r: Row) => ({ institute: r._id, users: r.count })),
    top_skills: topSkills.map((r: Row) => ({ skill: r._id, users: r.count })),
  };
}

async function usersSection(params: URLSearchParams, limit: number, offset: number) {
  const q = (params.get("q") || "").trim().slice(0, 120);
  const role = params.get("role") || "";
  const status = params.get("status") || "";
  const institute = (params.get("institute") || "").trim().slice(0, 120);
  const filter: Row = {};
  if (["Student", "Client", "Professor", "Admin"].includes(role)) filter.role = role;
  if (status === "banned") filter.banned = true;
  else if (status === "verified") filter.verified = true;
  else if (status === "pending_card") {
    filter.studentVerificationMethod = "card";
    filter.studentVerificationStatus = "pending";
  } else if (status === "pending_company") filter.companyStatus = "pending";
  else if (status === "email_unverified") filter.emailVerified = null;
  if (institute) filter.institute = { $regex: escapeRegex(institute), $options: "i" };
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [
      { name: regex }, { email: regex }, { phone: regex }, { rollNumber: regex },
      { username: regex }, { institute: regex }, { companyName: regex },
    ];
  }
  const [total, rows] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).select(USER_SELECT).sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
  ]);
  const countsFor = await userCounts(rows.map((r: Row) => r._id));
  return {
    total, limit, offset,
    users: rows.map((row: Row) => serializeUser(row, countsFor(String(row._id)))),
  };
}

async function userSection(userId: string) {
  if (!isValidId(userId)) return null;
  const row = await User.findById(userId).select(USER_SELECT).lean();
  if (!row) return null;
  const id = new mongoose.Types.ObjectId(userId);
  const [
    countsFor, postApps, oppApps, posts, escrows, reportsAgainst, reportsBy,
    oppReportsBy, messagesSent, lastMessage, conversations, followers, following,
    connectionsAccepted,
  ] = await Promise.all([
    userCounts([id]),
    Application.find({ applicantId: id }).sort({ createdAt: -1 }).limit(100)
      .populate("postId", "title postType price").populate("ownerId", "name email").lean(),
    OpportunityApplication.find({ applicantId: id }).sort({ createdAt: -1 }).limit(100)
      .populate("opportunityId", "title type organization status deadline").lean(),
    Post.find({ authorId: id }).select("title postType price skills likes comments createdAt")
      .sort({ createdAt: -1 }).limit(50).lean(),
    EscrowOrder.find({ $or: [{ buyerId: id }, { sellerId: id }] }).sort({ createdAt: -1 }).limit(50)
      .populate("postId", "title").populate("buyerId", "name email").populate("sellerId", "name email").lean(),
    Report.find({ targetType: "user", targetId: id }).sort({ createdAt: -1 }).limit(50)
      .populate("reporterId", "name email").lean(),
    Report.find({ reporterId: id }).sort({ createdAt: -1 }).limit(50).lean(),
    OpportunityReport.find({ reporterId: id }).sort({ createdAt: -1 }).limit(50)
      .populate("opportunityId", "title").lean(),
    Message.countDocuments({ senderId: id }),
    Message.findOne({ senderId: id }).select("createdAt").sort({ createdAt: -1 }).lean(),
    Conversation.countDocuments({ memberIds: id }),
    Follow.countDocuments({ followingId: id }),
    Follow.countDocuments({ followerId: id }),
    Connection.countDocuments({
      status: "accepted",
      $or: [{ requesterId: id }, { receiverId: id }],
    }),
  ]);
  const serializeReport = (r: Row) => ({
    id: String(r._id), target_type: r.targetType, target_id: String(r.targetId),
    reason: r.reason, status: r.status,
    reporter_name: r.reporterId?.name || null, reporter_email: r.reporterId?.email || null,
    created_at: toIso(r.createdAt),
  });
  return {
    user: serializeUser(row as Row, countsFor(userId)),
    social: { followers, following, connections: connectionsAccepted },
    // Metadata only — message bodies are never exposed to the admin API.
    messages: {
      sent: messagesSent, conversations,
      last_sent_at: toIso((lastMessage as Row | null)?.createdAt),
    },
    applications: [
      ...postApps.map((a: Row) => ({
        id: String(a._id), kind: "post", status: a.status,
        target_id: String(a.postId?._id || a.postId),
        target_title: a.postId?.title || null, target_type: a.postId?.postType || null,
        price: a.postId?.price ?? null,
        owner_name: a.ownerId?.name || null, owner_email: a.ownerId?.email || null,
        created_at: toIso(a.createdAt),
      })),
      ...oppApps.map((a: Row) => ({
        id: String(a._id), kind: "opportunity", status: a.status,
        target_id: String(a.opportunityId?._id || a.opportunityId),
        target_title: a.opportunityId?.title || null, target_type: a.opportunityId?.type || null,
        organization: a.opportunityId?.organization || null,
        opportunity_status: a.opportunityId?.status || null,
        deadline: toIso(a.opportunityId?.deadline),
        cover_note: a.coverNote || null,
        created_at: toIso(a.createdAt),
      })),
    ].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))),
    posts: posts.map((p: Row) => ({
      id: String(p._id), title: p.title || null, post_type: p.postType,
      price: p.price ?? null, skills: p.skills || [],
      likes: (p.likes || []).length, comments: (p.comments || []).length,
      created_at: toIso(p.createdAt),
    })),
    escrows: escrows.map((e: Row) => ({
      id: String(e._id), post_title: e.postId?.title || null,
      role: String(e.buyerId?._id || e.buyerId) === userId ? "buyer" : "seller",
      buyer_name: e.buyerId?.name || null, seller_name: e.sellerId?.name || null,
      amount_pkr: e.amountPkr, method: e.method, tid: e.tid, status: e.status,
      created_at: toIso(e.createdAt),
    })),
    reports_against: reportsAgainst.map(serializeReport),
    reports_by: [
      ...reportsBy.map(serializeReport),
      ...oppReportsBy.map((r: Row) => ({
        id: String(r._id), target_type: "opportunity",
        target_id: String(r.opportunityId?._id || r.opportunityId),
        target_title: r.opportunityId?.title || null,
        reason: r.reason, status: r.status, created_at: toIso(r.createdAt),
      })),
    ],
  };
}

async function applicationsSection(params: URLSearchParams, limit: number, offset: number) {
  const q = (params.get("q") || "").trim().slice(0, 120);
  const status = params.get("status") || "";
  const institute = (params.get("institute") || "").trim().slice(0, 120);
  const applicantFilter: Row = {};
  if (institute) applicantFilter.institute = { $regex: escapeRegex(institute), $options: "i" };
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: "i" };
    applicantFilter.$or = [
      { name: regex }, { email: regex }, { phone: regex }, { rollNumber: regex },
    ];
  }
  let applicantIds: unknown[] | null = null;
  if (Object.keys(applicantFilter).length) {
    const matched = await User.find(applicantFilter).select("_id").limit(2000).lean();
    applicantIds = matched.map((u: Row) => u._id);
  }
  const base: Row = applicantIds ? { applicantId: { $in: applicantIds } } : {};
  const postFilter: Row = { ...base };
  const oppFilter: Row = { ...base };
  // Post applications only ever carry "submitted"; a status filter for
  // opportunity-only states correctly empties the post side.
  if (status) { postFilter.status = status; oppFilter.status = status; }
  const fetchCount = offset + limit;
  const [postTotal, oppTotal, postRows, oppRows] = await Promise.all([
    Application.countDocuments(postFilter),
    OpportunityApplication.countDocuments(oppFilter),
    Application.find(postFilter).sort({ createdAt: -1 }).limit(fetchCount)
      .populate("applicantId", "name email phone institute rollNumber role")
      .populate("postId", "title postType price")
      .populate("ownerId", "name email").lean(),
    OpportunityApplication.find(oppFilter).sort({ createdAt: -1 }).limit(fetchCount)
      .populate("applicantId", "name email phone institute rollNumber role")
      .populate("opportunityId", "title type organization status deadline").lean(),
  ]);
  const applicant = (a: Row) => ({
    id: String(a.applicantId?._id || a.applicantId),
    name: a.applicantId?.name || null, email: a.applicantId?.email || null,
    phone: a.applicantId?.phone || null, institute: a.applicantId?.institute || null,
    roll_number: a.applicantId?.rollNumber || null, role: a.applicantId?.role || null,
  });
  const unified = [
    ...postRows.map((a: Row) => ({
      id: String(a._id), kind: "post", status: a.status, applicant: applicant(a),
      target_id: String(a.postId?._id || a.postId),
      target_title: a.postId?.title || null, target_type: a.postId?.postType || null,
      price: a.postId?.price ?? null,
      owner_name: a.ownerId?.name || null, owner_email: a.ownerId?.email || null,
      created_at: toIso(a.createdAt), updated_at: toIso(a.updatedAt),
    })),
    ...oppRows.map((a: Row) => ({
      id: String(a._id), kind: "opportunity", status: a.status, applicant: applicant(a),
      target_id: String(a.opportunityId?._id || a.opportunityId),
      target_title: a.opportunityId?.title || null, target_type: a.opportunityId?.type || null,
      organization: a.opportunityId?.organization || null,
      opportunity_status: a.opportunityId?.status || null,
      deadline: toIso(a.opportunityId?.deadline),
      cover_note: a.coverNote || null,
      created_at: toIso(a.createdAt), updated_at: toIso(a.updatedAt),
    })),
  ].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  return {
    total: postTotal + oppTotal, post_total: postTotal, opportunity_total: oppTotal,
    limit, offset, applications: unified.slice(offset, offset + limit),
  };
}

async function opportunitiesSection(params: URLSearchParams, limit: number, offset: number) {
  const q = (params.get("q") || "").trim().slice(0, 120);
  const status = params.get("status") || "";
  const type = params.get("type") || "";
  const filter: Row = {};
  if (["pending", "approved", "rejected", "removed"].includes(status)) filter.status = status;
  if (["scholarship", "internship", "job", "gig"].includes(type)) filter.type = type;
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ title: regex }, { organization: regex }];
  }
  const [total, rows] = await Promise.all([
    Opportunity.countDocuments(filter),
    Opportunity.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit)
      .populate("posterId", "name email phone role companyName institute").lean(),
  ]);
  const appCounts = await countBy(OpportunityApplication, "opportunityId", rows.map((r: Row) => r._id));
  return {
    total, limit, offset,
    opportunities: rows.map((o: Row) => ({
      id: String(o._id), type: o.type, title: o.title,
      organization: o.organization || null, status: o.status,
      deadline: toIso(o.deadline), fee_pkr: o.feePkr ?? null,
      stipend_pkr: o.stipendPkr ?? null, eligibility: o.eligibility || {},
      external_url: o.externalUrl || null, source_url: o.sourceUrl || null,
      applications: appCounts.get(String(o._id)) || 0,
      poster: {
        id: String(o.posterId?._id || o.posterId),
        name: o.posterId?.name || null, email: o.posterId?.email || null,
        phone: o.posterId?.phone || null, role: o.posterId?.role || null,
        company_name: o.posterId?.companyName || null,
        institute: o.posterId?.institute || null,
      },
      created_at: toIso(o.createdAt),
    })),
  };
}

async function contentSection(limit: number) {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const [
    postsByType, recentPosts, messagesTotal, messagesPerDay,
    escrowByStatus, recentEscrows, recentReports, recentOppReports,
  ] = await Promise.all([
    groupCounts(Post, "postType"),
    Post.find({}).select("title postType price skills likes comments authorId createdAt")
      .sort({ createdAt: -1 }).limit(limit)
      .populate("authorId", "name email role").lean(),
    Message.countDocuments({}),
    // Metadata only: daily message volume, never bodies.
    Message.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    groupCounts(EscrowOrder, "status"),
    EscrowOrder.find({}).sort({ createdAt: -1 }).limit(limit)
      .populate("postId", "title").populate("buyerId", "name email").populate("sellerId", "name email").lean(),
    Report.find({}).sort({ createdAt: -1 }).limit(limit).populate("reporterId", "name email").lean(),
    OpportunityReport.find({}).sort({ createdAt: -1 }).limit(limit)
      .populate("reporterId", "name email").populate("opportunityId", "title").lean(),
  ]);
  return {
    posts: {
      total: Object.values(postsByType).reduce((a, b) => a + b, 0),
      by_type: postsByType,
      recent: recentPosts.map((p: Row) => ({
        id: String(p._id), title: p.title || null, post_type: p.postType,
        price: p.price ?? null, skills: p.skills || [],
        likes: (p.likes || []).length, comments: (p.comments || []).length,
        author_name: p.authorId?.name || null, author_email: p.authorId?.email || null,
        created_at: toIso(p.createdAt),
      })),
    },
    messages: {
      total: messagesTotal,
      per_day_14d: messagesPerDay.map((r: Row) => ({ day: r._id, count: r.count })),
    },
    escrow: {
      by_status: escrowByStatus,
      recent: recentEscrows.map((e: Row) => ({
        id: String(e._id), post_title: e.postId?.title || null,
        buyer_name: e.buyerId?.name || null, buyer_email: e.buyerId?.email || null,
        seller_name: e.sellerId?.name || null, seller_email: e.sellerId?.email || null,
        amount_pkr: e.amountPkr, method: e.method, tid: e.tid, status: e.status,
        created_at: toIso(e.createdAt),
      })),
    },
    reports: [
      ...recentReports.map((r: Row) => ({
        id: String(r._id), target_type: r.targetType, target_id: String(r.targetId),
        reason: r.reason, status: r.status,
        reporter_name: r.reporterId?.name || null, reporter_email: r.reporterId?.email || null,
        created_at: toIso(r.createdAt),
      })),
      ...recentOppReports.map((r: Row) => ({
        id: String(r._id), target_type: "opportunity",
        target_id: String(r.opportunityId?._id || r.opportunityId),
        target_title: r.opportunityId?.title || null,
        reason: r.reason, status: r.status,
        reporter_name: r.reporterId?.name || null, reporter_email: r.reporterId?.email || null,
        created_at: toIso(r.createdAt),
      })),
    ].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))),
  };
}

async function auditSection(params: URLSearchParams, limit: number, offset: number) {
  const q = (params.get("q") || "").trim().slice(0, 120);
  const filter: Row = {};
  if (q) {
    const regex = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ action: regex }, { adminEmail: regex }, { targetType: regex }, { targetId: regex }];
  }
  const [total, rows] = await Promise.all([
    AdminAuditLog.countDocuments(filter),
    AdminAuditLog.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
  ]);
  return {
    total, limit, offset,
    audit: rows.map((r: Row) => ({
      id: String(r._id), admin_id: String(r.adminId), admin_email: r.adminEmail || null,
      action: r.action, target_type: r.targetType || null, target_id: r.targetId || null,
      details: r.details || {}, ip: r.ip || null, created_at: toIso(r.createdAt),
    })),
  };
}

export async function GET(request: Request) {
  try {
    const { actor, error } = await requireAdmin();
    if (!error) { const denied = requirePermission(actor, "data_center"); if (denied) return denied; }
    if (error || !actor) return error;
    const params = new URL(request.url).searchParams;
    const section = params.get("section") || "overview";
    const limit = clampInt(params.get("limit"), 50, 1, 200);
    const offset = clampInt(params.get("offset"), 0, 0, 100000);
    const userId = params.get("user_id") || "";

    let payload: Row;
    switch (section) {
      case "overview": payload = await overviewSection(); break;
      case "users": payload = await usersSection(params, limit, offset); break;
      case "user": {
        const detail = await userSection(userId);
        if (!detail) return NextResponse.json({ error: "User not found." }, { status: 404 });
        payload = detail;
        break;
      }
      case "applications": payload = await applicationsSection(params, limit, offset); break;
      case "opportunities": payload = await opportunitiesSection(params, limit, offset); break;
      case "content": payload = await contentSection(limit); break;
      case "audit": payload = await auditSection(params, limit, offset); break;
      default:
        return NextResponse.json({ error: "Unknown section." }, { status: 400 });
    }

    await auditAdmin(actor, "admin.data.view", {
      targetType: section === "user" ? "user" : section,
      targetId: section === "user" ? userId : null,
      details: {
        section,
        q_length: (params.get("q") || "").length,
        role: params.get("role") || null,
        status: params.get("status") || null,
        type: params.get("type") || null,
        institute_filter: Boolean(params.get("institute")),
        limit, offset,
      },
      request,
    });
    return NextResponse.json(
      { section, ...payload },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return serverError(error, "GET /api/admin/data");
  }
}
