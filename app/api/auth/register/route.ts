import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { LIMITS, cleanCgpa, cleanInternships, cleanProjects, cleanSkills, emailError, nameError, normalizeRollNumber, optionalText, passwordError, rollNumberError } from "@/lib/limits";
import { claimCard, findClaimableCard } from "@/lib/server/private-card";
import { DUPLICATE_ROLL_ERROR, duplicateRollFlag } from "@/lib/server/student-verification";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { businessTypeError, degreeError, industryError, instituteError, instituteMismatchError, semesterError } from "@/lib/profile-options";
import { attributeReferral, rememberSignupSignals } from "@/lib/server/referral-models";

export async function POST(request: Request) {
  try {
    const limited = rateLimit(`register:${clientIp(request)}`, 5, 60 * 60 * 1000);
    if (limited) return limited;
    const body = await readJson(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    // Talaash has exactly two account types: Student and Company
    // (stored as "Client"). No professor/professional accounts.
    const role = body.role === "Company" ? "Client" : body.role;
    if (role !== "Student" && role !== "Client") {
      return NextResponse.json({ error: "Choose Student or Company to create an account." }, { status: 400 });
    }
    // Students verify either by university email or by student card.
    const verificationMethod = role === "Student" && body.verification_method === "card" ? "card" : role === "Student" ? "email" : null;
    const invalid = nameError(name) || emailError(email) || passwordError(password);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    const optional = [
      ["Institute", body.institute, LIMITS.institute],
      ["Degree", body.degree, LIMITS.degree],
      ["Semester", body.semester, LIMITS.semester],
      ["City", body.city, LIMITS.city],
      ["Short intro", body.bio, LIMITS.bio],
      ["What work do you want?", body.work_wanted, LIMITS.workWanted],
      ["Company name", body.company_name, LIMITS.companyName],
      ["Company type", body.company_type, LIMITS.companyType],
      ["Industry", body.industry, LIMITS.industry],
      ["Description", body.description, LIMITS.description],
    ] as const;
    const cleaned: Record<string, string | undefined> = {};
    for (const [label, raw, max] of optional) {
      const { value, error } = optionalText(label, raw, max);
      if (error) return NextResponse.json({ error }, { status: 400 });
      cleaned[label] = value;
    }
    if (role === "Client") {
      const companyName = cleaned["Company name"] || "";
      if (companyName.length < 2) {
        return NextResponse.json({ error: "Enter your company or startup name (at least 2 characters)." }, { status: 400 });
      }
      const clientInvalid =
        businessTypeError(cleaned["Company type"] || "") ||
        industryError(cleaned["Industry"] || "");
      if (clientInvalid) return NextResponse.json({ error: clientInvalid }, { status: 400 });
    } else {
      const formatInvalid =
        instituteError(cleaned["Institute"] || "") ||
        degreeError(cleaned["Degree"] || "") ||
        semesterError(cleaned["Semester"] || "") ||
        (role === "Student" && verificationMethod === "email" ? instituteMismatchError(cleaned["Institute"] || "", email) : null);
      if (formatInvalid) return NextResponse.json({ error: formatInvalid }, { status: 400 });
    }
    const { skills, error: skillsInvalid } = cleanSkills(body.skills);
    if (skillsInvalid) return NextResponse.json({ error: skillsInvalid }, { status: 400 });
    const cgpaResult = role === "Student" ? cleanCgpa(body.cgpa) : { cgpa: null, error: null };
    if (cgpaResult.error) return NextResponse.json({ error: cgpaResult.error }, { status: 400 });
    const projectsResult = role === "Student" ? cleanProjects(body.projects) : { projects: [], error: null };
    if (projectsResult.error) return NextResponse.json({ error: projectsResult.error }, { status: 400 });
    const internshipsResult = role === "Student" ? cleanInternships(body.internships) : { internships: [], error: null };
    if (internshipsResult.error) return NextResponse.json({ error: internshipsResult.error }, { status: 400 });
    if (role === "Student" && verificationMethod === "card") {
      if (!cleaned["Institute"] || !cleaned["Degree"] || !cleaned["Semester"]) {
        return NextResponse.json({ error: "Choose your institute, degree and semester for student-card verification." }, { status: 400 });
      }
      const rollInvalid = rollNumberError(body.roll_number);
      if (rollInvalid) return NextResponse.json({ error: rollInvalid }, { status: 400 });
      if (!body.student_card_upload_id || !body.student_card_token) {
        return NextResponse.json({ error: "Upload a clear photo of the front of your student card." }, { status: 400 });
      }
    }
    if (role === "Student" && verificationMethod === "email" && !/\.(edu\.pk|ac\.pk)$/.test((email.split("@")[1] || "").toLowerCase())) {
      return NextResponse.json({ error: "Students need a .edu.pk or .ac.pk email." }, { status: 400 });
    }
    const avatar = optionalText("Profile picture link", body.avatar_url, LIMITS.avatarUrl);
    if (avatar.error) return NextResponse.json({ error: avatar.error }, { status: 400 });
    if (avatar.value && !avatar.value.startsWith("https://res.cloudinary.com/")) {
      return NextResponse.json({ error: "Profile picture must be uploaded through Talaash." }, { status: 400 });
    }
    // Everything entered in onboarding is saved on the user record, so
    // profile/feed show it immediately after verification — no re-entry.
    const onboarding = {
      name, role,
      institute: role === "Client" ? undefined : cleaned["Institute"],
      degree: role === "Client" ? undefined : cleaned["Degree"],
      semester: role === "Client" ? undefined : cleaned["Semester"],
      city: cleaned["City"],
      skills,
      cgpa: cgpaResult.cgpa,
      projects: projectsResult.projects,
      internships: internshipsResult.internships,
      bio: cleaned["Short intro"], workWanted: cleaned["What work do you want?"],
      companyName: role === "Client" ? cleaned["Company name"] : undefined,
      companyType: role === "Client" ? cleaned["Company type"] : undefined,
      industry: role === "Client" ? cleaned["Industry"] : undefined,
      description: cleaned["Description"],
      avatarUrl: avatar.value,
      studentVerificationMethod: verificationMethod,
      studentVerificationStatus: verificationMethod === "card" ? "pending" : "not_required",
      rollNumber: verificationMethod === "card" ? normalizeRollNumber(body.roll_number) : undefined,
      studentCardUrl: undefined,
      studentCardSubmittedAt: verificationMethod === "card" ? new Date() : undefined,
      studentCardReviewedAt: undefined,
      studentCardRejectionReason: undefined,
      companyStatus: role === "Client" ? "pending" : "not_required",
      companyReviewedAt: undefined,
      companyRejectionReason: undefined,
    };
    await connectDb();
    // Server-authoritative card check: the private upload must exist,
    // be unclaimed and match its claim token. Public/fake URLs rejected.
    let cardRow: any = null;
    if (role === "Student" && verificationMethod === "card") {
      cardRow = await findClaimableCard(body.student_card_upload_id, body.student_card_token);
      if (!cardRow) return NextResponse.json({ error: "That student card photo could not be verified. Please upload it again." }, { status: 400 });
    }
    const existing = await User.findOne({ email });
    if (role === "Student" && verificationMethod === "card" &&
        await duplicateRollFlag(existing?._id || null, cleaned["Institute"], normalizeRollNumber(body.roll_number))) {
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    if (existing?.emailVerified) return NextResponse.json({ error: "An account with this email already exists. Please log in." }, { status: 409 });
    let savedUser: any = existing;
    if (!existing) {
      savedUser = await User.create({
        email,
        passwordHash: await bcrypt.hash(password, 12),
        ...onboarding,
      });
    } else {
      // Re-registering an unverified account (e.g. first attempt never
      // verified): refresh onboarding fields instead of dropping them.
      Object.assign(existing, onboarding);
      existing.passwordHash = await bcrypt.hash(password, 12);
      await existing.save();
    }
    if (cardRow && savedUser) { await claimCard(cardRow, savedUser._id); savedUser.studentCardUploadId = cardRow._id; await savedUser.save(); }
    // Referral attribution (invite link ?ref=CODE). Never blocks signup.
    if (savedUser && !existing) {
      await rememberSignupSignals(String(savedUser._id), name, clientIp(request), body.device_id);
      await attributeReferral({
        code: body.referral_code,
        referredUserId: String(savedUser._id),
        referredEmail: email,
        referredRollNumber: verificationMethod === "card" ? normalizeRollNumber(body.roll_number) : null,
        ip: clientIp(request),
        deviceId: body.device_id,
      });
    }
    const sent = await issueOtp(email, "signup");
    if (!sent.sent) return NextResponse.json({ error: sent.error || "Verification email could not be sent." }, { status: 502 });
    return NextResponse.json({
      ok: true,
      message: "Verification code sent.",
      student_verification: verificationMethod === "card" ? "pending" : verificationMethod === "email" ? "email" : null,
    });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return NextResponse.json({ error: DUPLICATE_ROLL_ERROR }, { status: 409 });
    }
    return serverError(error, "POST /api/auth/register");
  }
}
