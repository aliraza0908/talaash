import mongoose, { Schema, models, model } from "mongoose";
import crypto from "crypto";
import { milestoneFor, premiumDaysFor } from "@/lib/referral";

// Referral collections live beside models.ts (same pattern as retention).
// Every count shown is a real row: clicks, joined accounts, verified ones.

const referralProfileSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  code: { type: String, required: true, unique: true, uppercase: true, index: true, maxlength: 16 },
  leaderboardOptIn: { type: Boolean, default: false },
  badge: { type: String, maxlength: 40, default: null },
  premiumDaysGranted: { type: Number, default: 0 },
  premiumUntil: { type: Date, default: null },
  // Hashes of the member's own signup signals, for anti-fake comparison.
  signupIpHash: { type: String, maxlength: 64 },
  signupDeviceHash: { type: String, maxlength: 64 },
}, { timestamps: true });

const referralSchema = new Schema({
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  referredUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  code: { type: String, required: true, uppercase: true, maxlength: 16 },
  flags: { type: [{ type: String, maxlength: 60 }], default: [] },
  flagStatus: { type: String, enum: ["clear", "flagged", "cleared_by_admin", "rejected_by_admin"], default: "clear", index: true },
  ipHash: { type: String, maxlength: 64 },
  deviceHash: { type: String, maxlength: 64 },
  verifiedAt: { type: Date, default: null },
}, { timestamps: true });
referralSchema.index({ referrerId: 1, createdAt: -1 });

// One invited-click row per code + visitor hash + day, so refreshes and
// bots re-opening the link do not inflate the invited count.
const referralClickSchema = new Schema({
  code: { type: String, required: true, uppercase: true, index: true, maxlength: 16 },
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  visitorHash: { type: String, required: true, maxlength: 64 },
  day: { type: String, required: true, maxlength: 10 },
}, { timestamps: true });
referralClickSchema.index({ code: 1, visitorHash: 1, day: 1 }, { unique: true });

export const ReferralProfile = models.ReferralProfile || model("ReferralProfile", referralProfileSchema);
export const Referral = models.Referral || model("Referral", referralSchema);
export const ReferralClick = models.ReferralClick || model("ReferralClick", referralClickSchema);

export function hashSignal(value: string | null | undefined): string | undefined {
  const v = String(value || "").trim();
  if (!v) return undefined;
  const salt = process.env.AUTH_SECRET || "talaash-referral";
  return crypto.createHash("sha256").update(`${salt}:${v}`).digest("hex");
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no I/L/O/0/1 confusion

export function randomReferralCode(name?: string): string {
  const prefix = String(name || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  let suffix = "";
  const bytes = crypto.randomBytes(6);
  for (const b of bytes) suffix += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return (prefix.length >= 3 ? prefix : "TAL") + suffix;
}

/** Get (or create) the member's referral profile with a unique code. */
export async function ensureReferralProfile(userId: string, name?: string) {
  const existing = await ReferralProfile.findOne({ userId });
  if (existing) return existing;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await ReferralProfile.create({ userId, code: randomReferralCode(name) });
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      const raced = await ReferralProfile.findOne({ userId });
      if (raced) return raced;
    }
  }
  throw new Error("Could not create a referral code. Please try again.");
}

/**
 * A referred member counts as verified when their email is verified and,
 * for card students / companies, their approval is not pending/rejected.
 */
export function isReferredVerified(user: Record<string, unknown> | null | undefined): boolean {
  if (!user || !user.emailVerified || user.banned) return false;
  if (user.studentVerificationStatus === "pending" || user.studentVerificationStatus === "rejected") return false;
  if (user.companyStatus === "pending" || user.companyStatus === "rejected") return false;
  return true;
}

/**
 * Grant milestone badge + Premium days idempotently from the real
 * verified, unflagged referral count. Safe to call on every dashboard load.
 */
export async function syncReferralRewards(referrerId: string) {
  const { User } = await import("./models");
  const rows = await Referral.find({ referrerId, flagStatus: { $in: ["clear", "cleared_by_admin"] } })
    .select("referredUserId verifiedAt").lean() as Record<string, unknown>[];
  const ids = rows.map((r) => r.referredUserId);
  const users = ids.length
    ? await User.find({ _id: { $in: ids } })
        .select("emailVerified banned studentVerificationStatus companyStatus").lean() as Record<string, unknown>[]
    : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  let verified = 0;
  for (const row of rows) {
    if (isReferredVerified(byId.get(String(row.referredUserId)))) {
      verified += 1;
      if (!row.verifiedAt) {
        await Referral.updateOne({ _id: row._id }, { verifiedAt: new Date() });
      }
    }
  }
  const profile = await ensureReferralProfile(referrerId);
  const milestone = milestoneFor(verified);
  const earnedDays = premiumDaysFor(verified);
  let changed = false;
  if ((profile.badge || null) !== (milestone?.badge || null)) { profile.badge = milestone?.badge || null; changed = true; }
  if (earnedDays > (profile.premiumDaysGranted || 0)) {
    const extra = earnedDays - (profile.premiumDaysGranted || 0);
    const base = profile.premiumUntil && profile.premiumUntil > new Date() ? profile.premiumUntil : new Date();
    profile.premiumUntil = new Date(base.getTime() + extra * 24 * 60 * 60 * 1000);
    profile.premiumDaysGranted = earnedDays;
    changed = true;
  }
  if (changed) await profile.save();
  return { profile, verified };
}

export { mongoose };

/**
 * Attribute a new signup to a referral code. Never throws: a bad code
 * must not block registration. Anti-fake signals flag the referral for
 * admin review instead of counting it toward rewards.
 */
export async function attributeReferral(opts: {
  code: unknown;
  referredUserId: string;
  referredEmail: string;
  referredRollNumber?: string | null;
  ip?: string | null;
  deviceId?: string | null;
}): Promise<void> {
  try {
    const { normalizeReferralCode, isReferralCode, referralFlags } = await import("@/lib/referral");
    const code = normalizeReferralCode(opts.code);
    if (!isReferralCode(code)) return;
    const profile = await ReferralProfile.findOne({ code });
    if (!profile) return;
    const referrerId = String(profile.userId);
    if (referrerId === opts.referredUserId) return; // no self-referral
    const already = await Referral.findOne({ referredUserId: opts.referredUserId }).select("_id").lean();
    if (already) return; // first attribution wins, never rewritten

    const ipHash = hashSignal(opts.ip);
    const deviceHash = hashSignal(opts.deviceId);
    const { User } = await import("./models");
    const referrer = await User.findById(referrerId).select("email rollNumber").lean() as Record<string, unknown> | null;
    const [sharedDeviceCount, sharedIpCount] = await Promise.all([
      deviceHash ? Referral.countDocuments({ deviceHash }) : Promise.resolve(0),
      ipHash ? Referral.countDocuments({ ipHash, referrerId }) : Promise.resolve(0),
    ]);
    const local = (e: unknown) => String(e || "").split("@")[0].replace(/[^a-z0-9]/g, "");
    const flags = referralFlags({
      sameDeviceAsReferrer: Boolean(deviceHash && profile.signupDeviceHash && deviceHash === profile.signupDeviceHash),
      sameIpAsReferrer: Boolean(ipHash && profile.signupIpHash && ipHash === profile.signupIpHash),
      sharedDeviceCount,
      sharedIpCount,
      sameRollAsReferrer: Boolean(opts.referredRollNumber && referrer?.rollNumber &&
        String(opts.referredRollNumber).toUpperCase() === String(referrer.rollNumber).toUpperCase()),
      emailLocalMatchesReferrer: Boolean(local(opts.referredEmail) && local(opts.referredEmail) === local(referrer?.email)),
    });
    await Referral.create({
      referrerId,
      referredUserId: opts.referredUserId,
      code,
      flags,
      flagStatus: flags.length ? "flagged" : "clear",
      ipHash,
      deviceHash,
    });
    const { notify } = await import("./notify");
    await notify(referrerId, "referral",
      flags.length
        ? "Someone joined with your invite link. It is under a quick review before it counts."
        : "Someone joined Talaash with your invite link.",
      "/referral", opts.referredUserId);
  } catch (error) {
    console.error("[referral] attribution failed", error);
  }
}

/** Remember a member's own signup signals for later anti-fake comparison. */
export async function rememberSignupSignals(userId: string, name: string, ip?: string | null, deviceId?: string | null) {
  try {
    const profile = await ensureReferralProfile(userId, name);
    let changed = false;
    const ipHash = hashSignal(ip);
    const deviceHash = hashSignal(deviceId);
    if (ipHash && !profile.signupIpHash) { profile.signupIpHash = ipHash; changed = true; }
    if (deviceHash && !profile.signupDeviceHash) { profile.signupDeviceHash = deviceHash; changed = true; }
    if (changed) await profile.save();
  } catch (error) {
    console.error("[referral] rememberSignupSignals failed", error);
  }
}
