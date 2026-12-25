import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { connectDb } from "@/lib/server/db";
import { ReferralClick, ReferralProfile, hashSignal } from "@/lib/server/referral-models";
import { normalizeReferralCode } from "@/lib/referral";
import { pkDay } from "@/lib/retention";

export const dynamic = "force-dynamic";

// Invite link: talaash.microx.tech/r/<CODE>
// Records one invited-click per visitor per day (real count), then sends
// the visitor to signup with the code attached for attribution.
export default async function ReferralLinkPage({ params }: { params: { code: string } }) {
  const code = normalizeReferralCode(params.code);
  if (code) {
    try {
      await connectDb();
      const profile = await ReferralProfile.findOne({ code }).select("userId").lean() as { userId: unknown } | null;
      if (profile) {
        const h = headers();
        const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "";
        const ua = h.get("user-agent") || "";
        const visitorHash = hashSignal(`${ip}|${ua}`) || "unknown";
        await ReferralClick.updateOne(
          { code, visitorHash, day: pkDay() },
          { $setOnInsert: { code, referrerId: profile.userId, visitorHash, day: pkDay() } },
          { upsert: true },
        );
      }
    } catch {
      // A failed click record must never block the invite.
    }
  }
  redirect(code ? `/auth?ref=${encodeURIComponent(code)}` : "/auth");
}
