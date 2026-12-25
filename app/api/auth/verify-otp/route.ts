import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { verifyOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { emailError } from "@/lib/limits";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    const code = String(body.code || "").trim();
    if (emailError(email) || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Enter your email and the 6-digit code." }, { status: 400 });
    const result = await verifyOtp(email, code, "signup");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    await connectDb();
    const user = await User.findOneAndUpdate({ email }, { emailVerified: new Date() }, { new: true });
    if (!user) return NextResponse.json({ error: "Account not found. Please sign up again." }, { status: 404 });
    return NextResponse.json({ ok: true, message: "Email verified. You can now log in." });
  } catch (error) {
    return serverError(error, "POST /api/auth/verify-otp");
  }
}
