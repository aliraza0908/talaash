import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { ensureAdmin, isAdminEmail } from "@/lib/server/admin";
import { LIMITS, cleanSkills, nameError, textError } from "@/lib/limits";
import { businessTypeError, degreeError, industryError, instituteError, instituteMatchesEmail, instituteMismatchError, semesterError } from "@/lib/profile-options";

function publicProfile(user: Record<string, unknown>, includeEmail: boolean) {
  return {
    id: String(user._id),
    name: user.name,
    // Email is private: only the owner ever sees it.
    email: includeEmail ? user.email : null,
    role: user.role,
    institute: user.institute || null,
    degree: user.degree || null,
    semester: user.semester || null,
    city: user.city || null,
    skills: user.skills || [],
    bio: user.bio || null,
    work_wanted: user.workWanted || null,
    avatar_url: user.avatarUrl || null,
    company_name: user.companyName || null,
    company_type: user.companyType || null,
    industry: user.industry || null,
    description: user.description || null,
    verified: Boolean(user.verified),
    is_admin: user.role === "Admin" || isAdminEmail(user.email),
    // Honest check only: the account email domain matches the institute.
    institute_verified: instituteMatchesEmail(String(user.institute || ""), String(user.email || "")),
  };
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const viewedId = new URL(request.url).searchParams.get("user") || me.id;
    if (!isValidId(viewedId)) {
      return NextResponse.json({ error: "Invalid profile." }, { status: 400 });
    }
    await connectDb();
    const user = await User.findById(viewedId).lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    if (viewedId === me.id) await ensureAdmin(user as { _id: unknown; email?: unknown; role?: unknown; banned?: unknown });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, viewedId === me.id),
    });
  } catch (error) {
    return serverError(error, "GET /api/profile");
  }
}

export async function PATCH(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const patch: Record<string, unknown> = {};
    for (const [key, field, label, max] of [
      ["name", "name", "Full name", LIMITS.name],
      ["institute", "institute", "Institute", LIMITS.institute],
      ["degree", "degree", "Degree", LIMITS.degree],
      ["semester", "semester", "Semester", LIMITS.semester],
      ["city", "city", "City", LIMITS.city],
      ["bio", "bio", "Short intro", LIMITS.bio],
      ["work_wanted", "workWanted", "What work do you want?", LIMITS.workWanted],
      ["avatar_url", "avatarUrl", "Profile picture link", LIMITS.avatarUrl],
      ["company_name", "companyName", "Company name", LIMITS.companyName],
      ["company_type", "companyType", "Business type", LIMITS.companyType],
      ["industry", "industry", "Industry", LIMITS.industry],
      ["description", "description", "Description", LIMITS.description],
    ] as const) {
      if (body[key] === null) { patch[field] = null; continue; }
      if (typeof body[key] !== "string") continue;
      const value = body[key].trim();
      const invalid = textError(label, value, max);
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
      patch[field] = value || null;
    }
    if (body.skills !== undefined) {
      const { skills, error } = cleanSkills(body.skills);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.skills = skills;
    }
    if ("name" in patch) {
      const invalid = nameError(String(patch.name || ""));
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }
    if (typeof patch.avatarUrl === "string" && patch.avatarUrl &&
        !patch.avatarUrl.startsWith("https://res.cloudinary.com/")) {
      return NextResponse.json({ error: "Profile picture must be uploaded through Talaash." }, { status: 400 });
    }
    const formatInvalid =
      instituteError(String(patch.institute || "")) ||
      degreeError(String(patch.degree || "")) ||
      semesterError(String(patch.semester || "")) ||
      businessTypeError(String(patch.companyType || "")) ||
      industryError(String(patch.industry || ""));
    if (formatInvalid) return NextResponse.json({ error: formatInvalid }, { status: 400 });
    await connectDb();
    if (typeof patch.institute === "string" && patch.institute) {
      const meRow = await User.findById(me.id).select("email role").lean();
      if (meRow?.role === "Student") {
        const mismatch = instituteMismatchError(patch.institute, String(meRow.email || ""));
        if (mismatch) return NextResponse.json({ error: mismatch }, { status: 400 });
      }
    }
    const user = await User.findByIdAndUpdate(me.id, patch, { new: true, runValidators: true }).lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, true),
    });
  } catch (error) {
    return serverError(error, "PATCH /api/profile");
  }
}
