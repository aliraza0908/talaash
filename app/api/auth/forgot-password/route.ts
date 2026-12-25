import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { issueOtp } from "@/lib/server/otp";
import { readJson } from "@/lib/server/http";
import { emailError } from "@/lib/limits";

const ANTI_PROBING_MESSAGE =
  "If an account exists for this email, a reset code has been sent.";

export async function POST(request: Request) {
  // Anti-probing: the response is identical whether or not the account
  // exists, is verified, or the email send hit the resend cooldown.
  try {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    const invalid = emailError(email);
    if (invalid) {
      return NextResponse.json({ error: invalid }, { status: 400 });
    }
    if (email) {
      await connectDb();
      const user = await User.findOne({ email }).select("emailVerified banned").lean();
      if (user?.emailVerified && !user.banned) {
        const sent = await issueOtp(email, "reset");
        if (!sent.sent) {
          console.error("[api] POST /api/auth/forgot-password OTP not sent:", sent.error);
        }
      }
    }
  } catch (error) {
    console.error("[api] POST /api/auth/forgot-password failed", error);
  }
  return NextResponse.json({ ok: true, message: ANTI_PROBING_MESSAGE });
}
