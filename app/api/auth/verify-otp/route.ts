import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { verifyOtp } from "@/lib/server/otp";
import { readJson, serverError } from "@/lib/server/http";
import { emailError } from "@/lib/limits";
import { Referral, syncReferralRewards } from "@/lib/server/referral-models";
import { notify } from "@/lib/server/notify";
import { sendTemplated } from "@/lib/server/email";
import { welcomeEmail } from "@/lib/server/email-templates";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    const code = String(body.code || "").trim();
    if (emailError(email) || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Enter your email and the 6-digit code." }, { status: 400 });
    const result = await verifyOtp(email, code, "signup");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    await connectDb();
    const before = await User.findOne({ email }).select("emailVerified").lean();
    const user = await User.findOneAndUpdate({ email }, { emailVerified: new Date() }, { new: true });
    if (!user) return NextResponse.json({ error: "Account not found. Please sign up again." }, { status: 404 });
    // Referral reward sync: a verified invitee may unlock a milestone.
    try {
      const referral = await Referral.findOne({ referredUserId: user._id }).select("referrerId flagStatus").lean() as { referrerId: unknown; flagStatus: string } | null;
      if (referral && referral.flagStatus !== "flagged" && referral.flagStatus !== "rejected_by_admin") {
        await syncReferralRewards(String(referral.referrerId));
        await notify(String(referral.referrerId), "referral", "Your invited friend verified their account. See your referral rewards.", "/referral", String(user._id));
      }
    } catch { /* referral sync must never block verification */ }
    if (!before?.emailVerified) {
      await sendTemplated(email, welcomeEmail(user.name, user.role)).catch(() => undefined);
    }
    return NextResponse.json({ ok: true, message: "Email verified. You can now log in." });
  } catch (error) {
    return serverError(error, "POST /api/auth/verify-otp");
  }
}
