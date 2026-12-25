import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { verifyOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { emailError, passwordError } from "@/lib/limits";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    const code = String(body.code || "").trim();
    const newPassword = String(body.newPassword || "");
    if (emailError(email) || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Enter your email and the 6-digit reset code." },
        { status: 400 },
      );
    }
    const invalid = passwordError(newPassword);
    if (invalid) {
      return NextResponse.json({ error: invalid.replace("Password", "New password") }, { status: 400 });
    }

    const result = await verifyOtp(email, code, "reset");
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    await connectDb();
    const user = await User.findOneAndUpdate(
      { email },
      { passwordHash: await bcrypt.hash(newPassword, 12) },
      { new: true },
    );
    if (!user) {
      return NextResponse.json(
        { error: "Account not found. Request a fresh reset code." },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      message: "Password updated. You can now log in.",
    });
  } catch (error) {
    return serverError(error, "POST /api/auth/reset-password");
  }
}
