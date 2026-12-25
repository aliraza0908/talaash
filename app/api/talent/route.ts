import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, User } from "@/lib/server/models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";
import { escapeRegex } from "@/lib/server/serialize";
import { isTrusted, studentVerification } from "@/lib/server/student-verification";
import { LIMITS } from "@/lib/limits";

// Company talent search: company pages (and admins) search students by
// skill, city and institute. Results are real student profiles only —
// email-verified, not banned, student-card approved where that applies.

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to search talent.");
    const params = new URL(request.url).searchParams;
    const skill = (params.get("skill") || "").trim();
    const city = (params.get("city") || "").trim();
    const institute = (params.get("institute") || "").trim();
    for (const value of [skill, city, institute]) {
      if (value.length > LIMITS.search) {
        return NextResponse.json({ error: `Search is too long (${LIMITS.search} characters max).` }, { status: 400 });
      }
    }
    await connectDb();
    const meUser = await User.findById(me.id).select("role").lean() as Record<string, unknown> | null;
    if (!meUser) return unauthorized("Sign in to search talent.");
    if (meUser.role !== "Client" && meUser.role !== "Admin") {
      return NextResponse.json(
        { error: "Talent search is for company pages. Students can find companies and gigs in Explore." },
        { status: 403 },
      );
    }

    const query: Record<string, unknown> = {
      role: "Student",
      emailVerified: { $ne: null },
      banned: { $ne: true },
      studentVerificationStatus: { $nin: ["pending", "rejected"] },
    };
    if (skill) query.skills = new RegExp(escapeRegex(skill), "i");
    if (city) query.city = new RegExp(escapeRegex(city), "i");
    if (institute) query.institute = new RegExp(escapeRegex(institute), "i");

    const students = await User.find(query)
      .select("name avatarUrl verified institute degree semester cgpa city skills bio workWanted projects internships studentVerificationMethod studentVerificationStatus")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const connections = await Connection.find({
      $or: [{ requesterId: me.id }, { receiverId: me.id }],
    }).lean();
    const statusByOther = new Map<string, string>();
    for (const connection of connections as Record<string, any>[]) {
      const other = String(connection.requesterId) === me.id
        ? String(connection.receiverId)
        : String(connection.requesterId);
      const status = connection.status === "accepted"
        ? "accepted"
        : connection.status === "pending"
          ? String(connection.requesterId) === me.id ? "pending_sent" : "pending_received"
          : "none";
      if (!statusByOther.has(other) || statusByOther.get(other) === "none") {
        statusByOther.set(other, status);
      }
    }

    return NextResponse.json({
      students: students.map((student: Record<string, any>) => ({
        id: String(student._id),
        name: student.name,
        avatar_url: student.avatarUrl || null,
        institute: student.institute || null,
        degree: student.degree || null,
        semester: student.semester || null,
        cgpa: typeof student.cgpa === "number" ? student.cgpa : null,
        city: student.city || null,
        skills: student.skills || [],
        bio: student.bio || null,
        work_wanted: student.workWanted || null,
        projects_count: Array.isArray(student.projects) ? student.projects.length : 0,
        internships_count: Array.isArray(student.internships) ? student.internships.length : 0,
        verified: isTrusted(student),
        verification_badge: studentVerification(student).badge,
        connection_status: statusByOther.get(String(student._id)) || "none",
      })),
    });
  } catch (error) {
    return serverError(error, "GET /api/talent");
  }
}
