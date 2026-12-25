import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { emailError } from "@/lib/limits";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    if (emailError(email)) return NextResponse.json({ error: "Enter your email first." }, { status: 400 });
    await connectDb();
    const user = await User.findOne({ email });
    // Same response either way so the endpoint cannot probe registered emails.
    if (user && !user.emailVerified) {
      const sent = await issueOtp(email, "signup");
      if (!sent.sent) return NextResponse.json({ error: sent.error }, { status: 429 });
    }
    return NextResponse.json({ ok: true, message: "If that email needs verification, a fresh code was sent." });
  } catch (error) {
    return serverError(error, "POST /api/auth/resend-otp");
  }
}
