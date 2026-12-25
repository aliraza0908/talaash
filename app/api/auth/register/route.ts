import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { LIMITS, cleanSkills, emailError, nameError, optionalText, passwordError } from "@/lib/limits";
import { businessTypeError, degreeError, industryError, instituteError, instituteMismatchError, semesterError } from "@/lib/profile-options";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = ["Student", "Client", "Professor"].includes(body.role) ? body.role : "Student";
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
        (role === "Student" ? instituteMismatchError(cleaned["Institute"] || "", email) : null);
      if (formatInvalid) return NextResponse.json({ error: formatInvalid }, { status: 400 });
    }
    const { skills, error: skillsInvalid } = cleanSkills(body.skills);
    if (skillsInvalid) return NextResponse.json({ error: skillsInvalid }, { status: 400 });
    if (role === "Student" && !/\.(edu\.pk|ac\.pk)$/.test(email.split("@")[1] || "")) {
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
      bio: cleaned["Short intro"], workWanted: cleaned["What work do you want?"],
      companyName: role === "Client" ? cleaned["Company name"] : undefined,
      companyType: role === "Client" ? cleaned["Company type"] : undefined,
      industry: role === "Client" ? cleaned["Industry"] : undefined,
      description: cleaned["Description"],
      avatarUrl: avatar.value,
    };
    await connectDb();
    const existing = await User.findOne({ email });
    if (existing?.emailVerified) return NextResponse.json({ error: "An account with this email already exists. Please log in." }, { status: 409 });
    if (!existing) {
      await User.create({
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
    const sent = await issueOtp(email, "signup");
    if (!sent.sent) return NextResponse.json({ error: sent.error || "Verification email could not be sent." }, { status: 502 });
    return NextResponse.json({ ok: true, message: "Verification code sent." });
  } catch (error) {
    return serverError(error, "POST /api/auth/register");
  }
}
