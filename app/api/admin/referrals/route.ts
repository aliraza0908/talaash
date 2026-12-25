import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { Referral, syncReferralRewards } from "@/lib/server/referral-models";
import { ensureAdmin } from "@/lib/server/admin";
import { hasPermission } from "@/lib/server/admin-management";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function requireAdmin() {
  const me = await getAuthUser();
  if (!me) return { error: unauthorized() };
  await connectDb();
  const user = await User.findById(me.id).select("email role banned adminLevel adminPermissions").lean() as any;
  if (!user || !(await ensureAdmin(user))) {
    return { error: NextResponse.json({ error: "Admin access only." }, { status: 403 }) };
  }
  if (!hasPermission(user, "referrals")) {
    return { error: NextResponse.json({ error: "Your admin role does not include this permission." }, { status: 403 }) };
  }
  return { me };
}

/** Flagged referrals for admin review (anti-fake queue). */
export async function GET() {
  try {
    const gate = await requireAdmin();
    if (gate.error) return gate.error;
    const rows = await Referral.find({ flagStatus: "flagged" }).sort({ createdAt: -1 }).limit(100)
      .populate("referrerId", "name email institute rollNumber")
      .populate("referredUserId", "name email institute rollNumber emailVerified studentVerificationStatus")
      .lean() as any[];
    return NextResponse.json({
      flagged: rows.map((r) => ({
        id: String(r._id),
        code: r.code,
        flags: r.flags || [],
        created_at: r.createdAt ? new Date(r.createdAt).toISOString() : null,
        referrer: r.referrerId && typeof r.referrerId === "object"
          ? { id: String(r.referrerId._id), name: r.referrerId.name, email: r.referrerId.email, institute: r.referrerId.institute || null, roll_number: r.referrerId.rollNumber || null }
          : null,
        referred: r.referredUserId && typeof r.referredUserId === "object"
          ? { id: String(r.referredUserId._id), name: r.referredUserId.name, email: r.referredUserId.email, institute: r.referredUserId.institute || null, roll_number: r.referredUserId.rollNumber || null, email_verified: Boolean(r.referredUserId.emailVerified) }
          : null,
      })),
    });
  } catch (error) {
    return serverError(error, "GET /api/admin/referrals");
  }
}

/** Admin clears a genuine referral or rejects a fake one. */
export async function PATCH(request: Request) {
  try {
    const gate = await requireAdmin();
    if (gate.error) return gate.error;
    const body = await readJson(request);
    const id = String(body.id || "");
    const action = String(body.action || "");
    if (!isValidId(id) || !["clear", "reject"].includes(action)) {
      return NextResponse.json({ error: "Choose a flagged referral and clear or reject it." }, { status: 400 });
    }
    const row = await Referral.findByIdAndUpdate(
      id,
      { flagStatus: action === "clear" ? "cleared_by_admin" : "rejected_by_admin" },
      { new: true },
    );
    if (!row) return NextResponse.json({ error: "Referral not found." }, { status: 404 });
    if (action === "clear") {
      await syncReferralRewards(String(row.referrerId));
      await notify(String(row.referrerId), "referral", "Your referral was reviewed and counted. See your rewards.", "/referral");
    }
    return NextResponse.json({ ok: true, flag_status: row.flagStatus });
  } catch (error) {
    return serverError(error, "PATCH /api/admin/referrals");
  }
}
