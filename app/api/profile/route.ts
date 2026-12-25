import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { ensureAdmin, isAdminEmail } from "@/lib/server/admin";
import { LIMITS, cleanAffiliations, cleanCgpa, cleanInternships, cleanProjects, cleanSkills, nameError, normalizeRollNumber, rollNumberError, textError } from "@/lib/limits";
import { DUPLICATE_ROLL_ERROR, duplicateRollFlag, isTrusted, studentVerification } from "@/lib/server/student-verification";
import { businessTypeError, degreeError, industryError, instituteError, instituteMatchesEmail, instituteMismatchError, semesterError } from "@/lib/profile-options";
import { isProfileComplete } from "@/lib/retention";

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
    cgpa: typeof user.cgpa === "number" ? user.cgpa : null,
    gender: includeEmail ? (user.gender || null) : null,
    province: user.province || null,
    projects: Array.isArray(user.projects)
      ? (user.projects as Record<string, unknown>[]).map((item) => ({
          title: item.title || "",
          description: item.description || "",
          link: item.link || null,
        }))
      : [],
    internships: Array.isArray(user.internships)
      ? (user.internships as Record<string, unknown>[]).map((item) => ({
          organization: item.organization || "",
          role: item.role || "",
          duration: item.duration || "",
        }))
      : [],
    affiliations: Array.isArray(user.affiliations)
      ? (user.affiliations as Record<string, any>[]).map((item) => {
          const company = item.companyId && typeof item.companyId === "object" ? item.companyId : null;
          return {
            company_id: String(company?._id || item.companyId || ""),
            company_name: company?.companyName || company?.name || null,
            company_avatar_url: company?.avatarUrl || null,
            role: item.role || "",
          };
        }).filter((item) => item.company_id)
      : [],
    // Phone/WhatsApp hidden unless owner opted in (or viewing own).
    phone: includeEmail || user.showPhone === true ? (user.phone || null) : null,
    show_phone: user.showPhone === true,
    weekly_digest: user.weeklyDigest === true,
    // Earned badge: every core profile checklist item is filled in.
    profile_complete: isProfileComplete(user as Parameters<typeof isProfileComplete>[0]),
    company_status: user.role === "Client" ? (user.companyStatus || "approved") : null,
    verified: isTrusted(user),
    // Public badge only; card image and roll number never leave the
    // owner/admin views below.
    verification_badge: studentVerification(user).badge,
    student_verification_status: studentVerification(user).status,
    student_verification_method: studentVerification(user).method,
    ...(includeEmail
      ? {
          roll_number: user.rollNumber || null,
          student_card_submitted: Boolean(user.studentCardUrl || user.studentCardUploadId),
          student_card_rejection_reason: user.studentCardRejectionReason || null,
        }
      : {}),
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
    const user = await User.findById(viewedId)
      .populate("affiliations.companyId", "name companyName avatarUrl role")
      .lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    // People under a company page: students who linked this company.
    let people: Record<string, unknown>[] = [];
    if ((user as Record<string, unknown>).role === "Client") {
      const rows = await User.find({
        "affiliations.companyId": viewedId,
        emailVerified: { $ne: null },
        banned: { $ne: true },
        studentVerificationStatus: { $nin: ["pending", "rejected"] },
      })
        .select("name avatarUrl institute degree semester city skills affiliations")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      people = rows.map((row: Record<string, any>) => ({
        id: String(row._id),
        name: row.name,
        avatar_url: row.avatarUrl || null,
        institute: row.institute || null,
        degree: row.degree || null,
        semester: row.semester || null,
        city: row.city || null,
        skills: row.skills || [],
        affiliation_role:
          (row.affiliations || []).find(
            (item: Record<string, unknown>) => String(item.companyId) === viewedId,
          )?.role || "",
      }));
    }
    if (viewedId === me.id) await ensureAdmin(user as { _id: unknown; email?: unknown; role?: unknown; banned?: unknown });
    return NextResponse.json({
      profile: { ...publicProfile(user as Record<string, unknown>, viewedId === me.id), people },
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
    if (body.cgpa !== undefined) {
      const { cgpa, error } = cleanCgpa(body.cgpa);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.cgpa = cgpa;
    }
    if (body.gender !== undefined) {
      if (!["female", "male", "other", null, ""].includes(body.gender)) return NextResponse.json({ error: "Choose a valid gender." }, { status: 400 });
      patch.gender = body.gender || null;
    }
    if (body.phone !== undefined) {
      const value = String(body.phone || "").trim();
      if (value && !/^[+0-9][0-9\s-]{6,18}$/.test(value)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
      patch.phone = value || null;
    }
    if (body.show_phone !== undefined) patch.showPhone = body.show_phone === true;
    if (body.weekly_digest !== undefined) patch.weeklyDigest = body.weekly_digest === true;
    if (body.province !== undefined) {
      const value = String(body.province || "").trim().slice(0, 60);
      patch.province = value || null;
    }
    if (body.projects !== undefined) {
      const { projects, error } = cleanProjects(body.projects);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.projects = projects;
    }
    if (body.internships !== undefined) {
      const { internships, error } = cleanInternships(body.internships);
      if (error) return NextResponse.json({ error }, { status: 400 });
      patch.internships = internships;
    }
    let affiliationInputs: { company_id: string; role: string }[] | null = null;
    if (body.affiliations !== undefined) {
      const { affiliations, error } = cleanAffiliations(body.affiliations);
      if (error) return NextResponse.json({ error }, { status: 400 });
      affiliationInputs = affiliations;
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
    if (body.roll_number !== undefined) {
      const rollInvalid = rollNumberError(body.roll_number);
      if (rollInvalid) return NextResponse.json({ error: rollInvalid }, { status: 400 });
      patch.rollNumber = normalizeRollNumber(body.roll_number);
    }
    await connectDb();
    const meRow = await User.findById(me.id)
      .select("email role institute rollNumber studentVerificationMethod studentVerificationStatus")
      .lean();
    if (typeof patch.institute === "string" && patch.institute && meRow?.role === "Student" && meRow.studentVerificationMethod !== "card") {
      const mismatch = instituteMismatchError(patch.institute, String(meRow.email || ""));
      if (mismatch) return NextResponse.json({ error: mismatch }, { status: 400 });
    }
    // Changing institute or roll number after card approval means the
    // approved card no longer matches: back to pending review.
    if (
      meRow?.studentVerificationMethod === "card" &&
      meRow.studentVerificationStatus === "approved" &&
      ((typeof patch.institute === "string" && patch.institute && patch.institute !== meRow.institute) ||
        (typeof patch.rollNumber === "string" && patch.rollNumber !== (meRow.rollNumber || "")))
    ) {
      patch.studentVerificationStatus = "pending";
      patch.studentCardReviewedAt = null;
    }
    if (affiliationInputs) {
      if (affiliationInputs.some((item) => item.company_id === me.id)) {
        return NextResponse.json({ error: "You cannot add your own page as your company." }, { status: 400 });
      }
      if (affiliationInputs.length) {
        const companies = await User.find({
          _id: { $in: affiliationInputs.map((item) => item.company_id) },
          role: "Client",
          emailVerified: { $ne: null },
          banned: { $ne: true },
        }).select("_id").lean();
        if (companies.length !== affiliationInputs.length) {
          return NextResponse.json({ error: "Choose a company page that exists on Talaash." }, { status: 400 });
        }
      }
      patch.affiliations = affiliationInputs.map((item) => ({ companyId: item.company_id, role: item.role }));
    }
    if (typeof patch.institute === "string") {
      patch.instituteKey = patch.institute.trim().toLowerCase().replace(/\s+/g, " ") || undefined;
    }
    const finalInstitute = typeof patch.institute === "string" && patch.institute ? patch.institute : meRow?.institute;
    const finalRoll = typeof patch.rollNumber === "string" ? patch.rollNumber : meRow?.rollNumber;
    if (finalRoll && await duplicateRollFlag(me.id, finalInstitute, finalRoll)) {
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    const user = await User.findByIdAndUpdate(me.id, patch, { new: true, runValidators: true })
      .populate("affiliations.companyId", "name companyName avatarUrl role")
      .lean();
    if (!user) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: publicProfile(user as Record<string, unknown>, true),
    });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    return serverError(error, "PATCH /api/profile");
  }
}
