import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = ["Student", "Client", "Professor"].includes(body.role) ? body.role : "Student";
    if (!name || !email || password.length < 8) return NextResponse.json({ error: "Name, email and an 8+ character password are required." }, { status: 400 });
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
        institute: body.institute || undefined, degree: body.degree || undefined,
        semester: body.semester || undefined, city: body.city || undefined,
        skills: Array.isArray(body.skills) ? body.skills.filter((s: unknown) => typeof s === "string") : [],
        bio: body.bio || undefined, workWanted: body.work_wanted || undefined,
        companyType: body.company_type || undefined, description: body.description || undefined,
      });
    }
    const sent = await issueOtp(email, "signup");
    if (!sent.sent) return NextResponse.json({ error: sent.error || "Verification email could not be sent." }, { status: 502 });
    return NextResponse.json({ ok: true, message: "Verification code sent." });
  } catch (error) {
    return serverError(error, "POST /api/auth/register");
  }
}
