import { NextResponse } from "next/server";
import {
  Application,
  Message,
  Opportunity,
  OpportunityApplication,
  Post,
  User,
} from "@/lib/server/models";
import { auditAdmin, requireAdmin, requirePermission } from "@/lib/server/admin-audit";
import { serverError } from "@/lib/server/http";
import { toIso } from "@/lib/server/serialize";
import {
  anonymizeRow,
  exportSalt,
  toCsv,
  type ExportRow,
} from "@/lib/server/admin-export-utils";

// Admin data export for analysis / model training.
//   GET /api/admin/export?dataset=users|applications|opportunities
//                        &format=csv|json&anonymized=1
// Full export carries email/phone/institute/roll/status/skills.
// Anonymised export salted-hashes id/name/email/roll (stable across
// datasets, so rows still join) and drops phone/card fields outright.
// Student-card URLs are never exported in either mode. Every export
// is audit-logged with dataset/format/anonymized/row count.

export const dynamic = "force-dynamic";

type Row = Record<string, any>;

const MAX_ROWS = 20000;

async function countMap(model: any, field: string): Promise<Map<string, number>> {
  const rows = await model.aggregate([{ $group: { _id: `$${field}`, count: { $sum: 1 } } }]);
  const map = new Map<string, number>();
  for (const row of rows) map.set(String(row._id), row.count);
  return map;
}

const USER_COLUMNS = [
  "id", "name", "email", "phone", "username", "role", "institute", "degree",
  "semester", "city", "province", "gender", "skills", "cgpa", "company_name",
  "company_type", "industry", "verified", "email_verified", "banned",
  "company_status", "student_verification_method", "student_verification_status",
  "roll_number", "posts_count", "applications_count", "messages_sent_count",
  "last_active_at", "created_at",
] as const;

async function usersDataset(): Promise<ExportRow[]> {
  const [rows, posts, postApps, oppApps, messages] = await Promise.all([
    User.find({})
      .select(
        "name email phone username role institute degree semester city province gender skills cgpa " +
          "companyName companyType industry verified emailVerified banned companyStatus " +
          "studentVerificationMethod studentVerificationStatus rollNumber lastActiveAt createdAt",
      )
      .sort({ createdAt: 1 })
      .limit(MAX_ROWS)
      .lean(),
    countMap(Post, "authorId"),
    countMap(Application, "applicantId"),
    countMap(OpportunityApplication, "applicantId"),
    countMap(Message, "senderId"),
  ]);
  return rows.map((u: Row) => {
    const id = String(u._id);
    return {
      id, name: u.name, email: u.email, phone: u.phone || null,
      username: u.username || null, role: u.role,
      institute: u.institute || null, degree: u.degree || null,
      semester: u.semester || null, city: u.city || null,
      province: u.province || null, gender: u.gender || null,
      skills: u.skills || [], cgpa: u.cgpa ?? null,
      company_name: u.companyName || null, company_type: u.companyType || null,
      industry: u.industry || null, verified: Boolean(u.verified),
      email_verified: Boolean(u.emailVerified), banned: Boolean(u.banned),
      company_status: u.companyStatus || "not_required",
      student_verification_method: u.studentVerificationMethod || null,
      student_verification_status: u.studentVerificationStatus || "not_required",
      roll_number: u.rollNumber || null,
      posts_count: posts.get(id) || 0,
      applications_count: (postApps.get(id) || 0) + (oppApps.get(id) || 0),
      messages_sent_count: messages.get(id) || 0,
      last_active_at: toIso(u.lastActiveAt), created_at: toIso(u.createdAt),
    };
  });
}

const APPLICATION_COLUMNS = [
  "id", "kind", "status", "applicant_id", "applicant_name", "applicant_email",
  "applicant_phone", "applicant_institute", "applicant_roll_number",
  "applicant_role", "applicant_skills", "applicant_cgpa", "target_id",
  "target_title", "target_type", "organization", "price", "cover_note",
  "created_at", "updated_at",
] as const;

async function applicationsDataset(): Promise<ExportRow[]> {
  const applicantSelect = "name email phone institute rollNumber role skills cgpa";
  const [postRows, oppRows] = await Promise.all([
    Application.find({}).sort({ createdAt: 1 }).limit(MAX_ROWS)
      .populate("applicantId", applicantSelect)
      .populate("postId", "title postType price").lean(),
    OpportunityApplication.find({}).sort({ createdAt: 1 }).limit(MAX_ROWS)
      .populate("applicantId", applicantSelect)
      .populate("opportunityId", "title type organization").lean(),
  ]);
  const applicant = (a: Row) => ({
    applicant_id: String(a.applicantId?._id || a.applicantId),
    applicant_name: a.applicantId?.name || null,
    applicant_email: a.applicantId?.email || null,
    applicant_phone: a.applicantId?.phone || null,
    applicant_institute: a.applicantId?.institute || null,
    applicant_roll_number: a.applicantId?.rollNumber || null,
    applicant_role: a.applicantId?.role || null,
    applicant_skills: a.applicantId?.skills || [],
    applicant_cgpa: a.applicantId?.cgpa ?? null,
  });
  const rows: ExportRow[] = [
    ...postRows.map((a: Row) => ({
      id: String(a._id), kind: "post", status: a.status, ...applicant(a),
      target_id: String(a.postId?._id || a.postId),
      target_title: a.postId?.title || null, target_type: a.postId?.postType || null,
      organization: null, price: a.postId?.price ?? null, cover_note: null,
      created_at: toIso(a.createdAt), updated_at: toIso(a.updatedAt),
    })),
    ...oppRows.map((a: Row) => ({
      id: String(a._id), kind: "opportunity", status: a.status, ...applicant(a),
      target_id: String(a.opportunityId?._id || a.opportunityId),
      target_title: a.opportunityId?.title || null,
      target_type: a.opportunityId?.type || null,
      organization: a.opportunityId?.organization || null,
      price: null, cover_note: a.coverNote || null,
      created_at: toIso(a.createdAt), updated_at: toIso(a.updatedAt),
    })),
  ];
  rows.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
  return rows.slice(0, MAX_ROWS);
}

const OPPORTUNITY_COLUMNS = [
  "id", "type", "title", "organization", "status", "deadline", "fee_pkr",
  "stipend_pkr", "eligibility_gender", "eligibility_province",
  "eligibility_city", "eligibility_min_cgpa", "eligibility_degree",
  "eligibility_min_semester", "eligibility_max_semester", "applications_count",
  "poster_id", "poster_name", "poster_email", "poster_phone", "poster_role",
  "poster_company_name", "poster_institute", "created_at",
] as const;

async function opportunitiesDataset(): Promise<ExportRow[]> {
  const [rows, appCounts] = await Promise.all([
    Opportunity.find({}).sort({ createdAt: 1 }).limit(MAX_ROWS)
      .populate("posterId", "name email phone role companyName institute").lean(),
    countMap(OpportunityApplication, "opportunityId"),
  ]);
  return rows.map((o: Row) => ({
    id: String(o._id), type: o.type, title: o.title,
    organization: o.organization || null, status: o.status,
    deadline: toIso(o.deadline), fee_pkr: o.feePkr ?? null,
    stipend_pkr: o.stipendPkr ?? null,
    eligibility_gender: o.eligibility?.gender || null,
    eligibility_province: o.eligibility?.province || null,
    eligibility_city: o.eligibility?.city || null,
    eligibility_min_cgpa: o.eligibility?.minCgpa ?? null,
    eligibility_degree: o.eligibility?.degree || null,
    eligibility_min_semester: o.eligibility?.minSemester ?? null,
    eligibility_max_semester: o.eligibility?.maxSemester ?? null,
    applications_count: appCounts.get(String(o._id)) || 0,
    poster_id: String(o.posterId?._id || o.posterId),
    poster_name: o.posterId?.name || null,
    poster_email: o.posterId?.email || null,
    poster_phone: o.posterId?.phone || null,
    poster_role: o.posterId?.role || null,
    poster_company_name: o.posterId?.companyName || null,
    poster_institute: o.posterId?.institute || null,
    created_at: toIso(o.createdAt),
  }));
}

const DATASETS: Record<string, { columns: readonly string[]; load: () => Promise<ExportRow[]>; hashFields: string[] }> = {
  users: {
    columns: USER_COLUMNS, load: usersDataset,
    hashFields: ["id", "name", "email", "username", "roll_number"],
  },
  applications: {
    columns: APPLICATION_COLUMNS, load: applicationsDataset,
    // applicant_id hashes with the same salt+input as users.id, so the
    // anonymised datasets still join. Phone is dropped, never hashed.
    hashFields: ["applicant_id", "applicant_name", "applicant_email", "applicant_roll_number"],
  },
  opportunities: {
    columns: OPPORTUNITY_COLUMNS, load: opportunitiesDataset,
    hashFields: ["poster_id", "poster_name", "poster_email"],
  },
};

export async function GET(request: Request) {
  try {
    const { actor, error } = await requireAdmin();
    if (!error) { const denied = requirePermission(actor, "data_export"); if (denied) return denied; }
    if (error || !actor) return error;
    const params = new URL(request.url).searchParams;
    const dataset = params.get("dataset") || "users";
    const format = params.get("format") || "csv";
    const anonymized = ["1", "true", "yes"].includes((params.get("anonymized") || "").toLowerCase());
    const spec = DATASETS[dataset];
    if (!spec) {
      return NextResponse.json(
        { error: "dataset must be users, applications or opportunities." },
        { status: 400 },
      );
    }
    if (!["csv", "json"].includes(format)) {
      return NextResponse.json({ error: "format must be csv or json." }, { status: 400 });
    }

    let rows = await spec.load();
    // Phone-like columns: dropped entirely when anonymised (the
    // anonymizeRow drop-list covers phone/whatsapp; dataset-prefixed
    // phone columns are removed here too).
    let columns = [...spec.columns];
    if (anonymized) {
      const salt = exportSalt();
      rows = rows.map((row) => {
        const clean = anonymizeRow(row, spec.hashFields, salt);
        for (const key of Object.keys(clean)) {
          if (key.endsWith("_phone") || key === "phone") delete clean[key];
        }
        return clean;
      });
      columns = columns.filter((c) => c !== "phone" && !c.endsWith("_phone"));
    }

    await auditAdmin(actor, "admin.export", {
      targetType: dataset,
      details: { dataset, format, anonymized, row_count: rows.length, truncated: rows.length >= MAX_ROWS },
      request,
    });

    const date = new Date().toISOString().slice(0, 10);
    const filename = `talaash-${dataset}-${anonymized ? "anonymized" : "full"}-${date}.${format}`;
    const headers = {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Row-Count": String(rows.length),
    };
    if (format === "json") {
      return new NextResponse(JSON.stringify(rows, null, 2), {
        headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
      });
    }
    // BOM so Excel reads UTF-8 names correctly.
    return new NextResponse("\uFEFF" + toCsv(rows, columns), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
    });
  } catch (error) {
    return serverError(error, "GET /api/admin/export");
  }
}
