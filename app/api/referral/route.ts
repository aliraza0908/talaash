import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import {
  Referral, ReferralClick, ReferralProfile,
  ensureReferralProfile, isReferredVerified, syncReferralRewards,
} from "@/lib/server/referral-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { REFERRAL_MILESTONES, milestoneFor, nextMilestone } from "@/lib/referral";

/* eslint-disable @typescript-eslint/no-explicit-any */

function siteUrl(request: Request): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
}

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const myUser = await User.findById(me.id).select("name").lean() as any;
    await ensureReferralProfile(me.id, myUser?.name);
    const { profile, verified } = await syncReferralRewards(me.id);

    const [invited, rows] = await Promise.all([
      ReferralClick.countDocuments({ referrerId: me.id }),
      Referral.find({ referrerId: me.id }).sort({ createdAt: -1 }).limit(100)
        .populate("referredUserId", "name avatarUrl role institute companyName emailVerified banned studentVerificationStatus companyStatus createdAt")
        .lean() as Promise<any[]>,
    ]);
    const joined = await Referral.countDocuments({ referrerId: me.id });
    const flagged = rows.filter((r) => r.flagStatus === "flagged").length;

    // Leaderboard: opt-in members only, ranked by real verified referrals.
    const opted = await ReferralProfile.find({ leaderboardOptIn: true }).select("userId badge").limit(200).lean() as any[];
    let leaderboard: any[] = [];
    if (opted.length) {
      const counts = await Referral.aggregate([
        { $match: { referrerId: { $in: opted.map((o) => o.userId) }, flagStatus: { $in: ["clear", "cleared_by_admin"] }, verifiedAt: { $ne: null } } },
        { $group: { _id: "$referrerId", n: { $sum: 1 } } },
      ]);
      const countBy = new Map(counts.map((c: any) => [String(c._id), Number(c.n) || 0]));
      const users = await User.find({ _id: { $in: opted.map((o) => o.userId) }, banned: { $ne: true } })
        .select("name avatarUrl institute companyName role").lean() as any[];
      const badgeBy = new Map(opted.map((o) => [String(o.userId), o.badge || null]));
      leaderboard = users
        .map((u) => ({
          id: String(u._id), name: u.name || "Member", avatar_url: u.avatarUrl || null,
          place: u.role === "Client" ? (u.companyName || "") : (u.institute || ""),
          verified: countBy.get(String(u._id)) || 0,
          badge: badgeBy.get(String(u._id)),
          is_me: String(u._id) === me.id,
        }))
        .filter((u) => u.verified > 0 || u.is_me)
        .sort((a, b) => b.verified - a.verified)
        .slice(0, 20);
    }

    const milestone = milestoneFor(verified);
    const next = nextMilestone(verified);
    return NextResponse.json({
      code: profile.code,
      link: `${siteUrl(request)}/r/${profile.code}`,
      counts: { invited, joined, verified, flagged },
      badge: profile.badge || milestone?.badge || null,
      premium_until: profile.premiumUntil ? new Date(profile.premiumUntil).toISOString() : null,
      premium_days_granted: profile.premiumDaysGranted || 0,
      leaderboard_opt_in: profile.leaderboardOptIn === true,
      milestones: REFERRAL_MILESTONES.map((m) => ({ ...m, reached: verified >= m.verified })),
      next_milestone: next ? { ...next, remaining: next.verified - verified } : null,
      referrals: rows.map((r) => {
        const u = r.referredUserId && typeof r.referredUserId === "object" ? r.referredUserId : null;
        return {
          id: String(r._id),
          name: u?.name || "Member",
          avatar_url: u?.avatarUrl || null,
          place: u?.role === "Client" ? (u?.companyName || "") : (u?.institute || ""),
          status: r.flagStatus === "flagged" ? "under_review"
            : r.flagStatus === "rejected_by_admin" ? "not_counted"
            : isReferredVerified(u) ? "verified" : "joined",
          joined_at: r.createdAt ? new Date(r.createdAt).toISOString() : null,
        };
      }),
      leaderboard,
    });
  } catch (error) {
    return serverError(error, "GET /api/referral");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    await connectDb();
    const myUser = await User.findById(me.id).select("name").lean() as any;
    const profile = await ensureReferralProfile(me.id, myUser?.name);
    if (typeof body.leaderboard_opt_in === "boolean") {
      profile.leaderboardOptIn = body.leaderboard_opt_in;
      await profile.save();
    }
    return NextResponse.json({ ok: true, leaderboard_opt_in: profile.leaderboardOptIn === true });
  } catch (error) {
    return serverError(error, "POST /api/referral");
  }
}
