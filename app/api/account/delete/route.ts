import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { issueOtp, verifyOtp } from "@/lib/server/otp";
import {
  deleteAccountPermanently, getDeletionBlockers,
} from "@/lib/server/account-deletion";
import { isDeleteConfirmation } from "@/lib/account-deletion";

// Permanent account deletion (English only, no grace period).
// GET    -> blockers (active escrow/order, admin) so the UI can explain
//           before the user starts.
// POST { action: "request-code" } -> emails a 6-digit deletion code.
// POST { password, code, confirm: "DELETE" } -> verifies all three,
//           then deletes the account and all data permanently.

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const exists = await User.exists({ _id: me.id });
    if (!exists) return unauthorized("This account no longer exists.");
    const blockers = await getDeletionBlockers(me.id);
    return NextResponse.json({ can_delete: blockers.length === 0, blockers });
  } catch (error) {
    return serverError(error, "account/delete GET");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const user = await User.findById(me.id).select("email passwordHash role").lean() as
      { email: string; passwordHash: string; role?: string } | null;
    if (!user) return unauthorized("This account no longer exists.");
    const body = await readJson(request);

    const blockers = await getDeletionBlockers(me.id);
    if (blockers.length) {
      return NextResponse.json(
        { error: blockers[0], blockers },
        { status: 409 },
      );
    }

    if (body.action === "request-code") {
      const sent = await issueOtp(user.email, "delete");
      if (!sent.sent) {
        return NextResponse.json(
          { error: sent.error || "The code could not be sent. Please try again." },
          { status: 429 },
        );
      }
      return NextResponse.json({ ok: true, message: "A 6-digit deletion code was sent to your email." });
    }

    if (!isDeleteConfirmation(body.confirm)) {
      return NextResponse.json(
        { error: "Type DELETE exactly to confirm permanent deletion." },
        { status: 400 },
      );
    }
    const password = String(body.password || "");
    if (!password || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json(
        { error: "Your password is incorrect. Account deletion was not started." },
        { status: 403 },
      );
    }
    const code = String(body.code || "").trim();
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Enter the 6-digit code sent to your email." },
        { status: 400 },
      );
    }
    const verified = await verifyOtp(user.email, code, "delete");
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: 403 });
    }

    const result = await deleteAccountPermanently(me.id);
    if (!result) return unauthorized("This account no longer exists.");
    if (result.blocked.length) {
      return NextResponse.json(
        { error: result.blocked[0], blockers: result.blocked },
        { status: 409 },
      );
    }
    return NextResponse.json({
      ok: true,
      message: "Your account and data have been permanently deleted.",
      counts: result.counts,
    });
  } catch (error) {
    return serverError(error, "account/delete POST");
  }
}
