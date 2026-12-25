import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { LIMITS, cleanSkills, emailError, nameError, optionalText, passwordError } from "@/lib/limits";
import { degreeError, instituteError, instituteMismatchError, semesterError } from "@/lib/profile-options";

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
      ["Company type", body.company_type, LIMITS.companyType],
      ["Description", body.description, LIMITS.description],
    ] as const;
    const cleaned: Record<string, string | undefined> = {};
    for (const [label, raw, max] of optional) {
      const { value, error } = optionalText(label, raw, max);
      if (error) return NextResponse.json({ error }, { status: 400 });
      cleaned[label] = value;
    }
    if (role !== "Client") {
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
    await connectDb();
    const existing = await User.findOne({ email });
    if (existing?.emailVerified) return NextResponse.json({ error: "An account with this email already exists. Please log in." }, { status: 409 });
    if (!existing) {
      await User.create({
        name, email, role,
        passwordHash: await bcrypt.hash(password, 12),
        institute: cleaned["Institute"], degree: cleaned["Degree"],
        semester: cleaned["Semester"], city: cleaned["City"],
        skills,
        bio: cleaned["Short intro"], workWanted: cleaned["What work do you want?"],
        companyType: cleaned["Company type"], description: cleaned["Description"],
      });
    }
    const sent = await issueOtp(email, "signup");
    if (!sent.sent) return NextResponse.json({ error: sent.error || "Verification email could not be sent." }, { status: 502 });
    return NextResponse.json({ ok: true, message: "Verification code sent." });
  } catch (error) {
    return serverError(error, "POST /api/auth/register");
  }
}
