import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { instituteMatchesEmail } from "@/lib/profile-options";

// Student verification has two honest routes:
//  - "email": a .edu.pk/.ac.pk address whose domain matches the institute
//  - "card": any email (OTP-verified) + a student-card photo an admin
//    reviews. Card students can sign in and browse while pending, but
//    posting, commenting, liking, connecting, messaging and escrow stay
//    locked until an admin approves the card.

type AnyUser = Record<string, any> | null | undefined;

export function studentVerification(user: AnyUser) {
  const role = user?.role || "Student";
  const method = user?.studentVerificationMethod || null;
  const status = user?.studentVerificationStatus || "not_required";
  const emailDomainVerified =
    role === "Student" &&
    instituteMatchesEmail(String(user?.institute || ""), String(user?.email || ""));
  const cardApproved = method === "card" && status === "approved";
  const studentVerified = role === "Student" && (emailDomainVerified || cardApproved);
  return {
    method: studentVerified ? (cardApproved && !emailDomainVerified ? "card" : "email") : method,
    status,
    studentVerified,
    emailDomainVerified,
    // Badge shown publicly; wording says exactly how trust was earned.
    badge: studentVerified
      ? cardApproved && !emailDomainVerified
        ? "Student verified by student card"
        : "Student verified by university email"
      : null,
    restricted: role === "Student" && method === "card" && status !== "approved",
  };
}

/** Company approval: new Client accounts are pending until an admin
 * approves. Accounts created before this field existed have no value
 * and are treated as approved. */
export function companyApproved(user: AnyUser): boolean {
  if (!user || user.role !== "Client") return true;
  return user.companyStatus !== "pending" && user.companyStatus !== "rejected";
}
export function companyGateResponse(user: AnyUser): NextResponse | null {
  if (companyApproved(user)) return null;
  return NextResponse.json(
    { error: "Your company account is waiting for Talaash approval. You can browse and complete your page; posting opens after approval." },
    { status: 403 },
  );
}

/** True when the user carries any trust tick (admin tick or student). */
export function isTrusted(user: AnyUser): boolean {
  return Boolean(user?.verified) || studentVerification(user).studentVerified;
}

/**
 * Gate for write actions. Returns a 403 response for card students whose
 * card is still pending/rejected, otherwise null. Assumes the caller has
 * already authenticated the session.
 */
export async function verificationGate(userId: string): Promise<NextResponse | null> {
  await connectDb();
  const user = await User.findById(userId)
    .select("role email institute verified studentVerificationMethod studentVerificationStatus banned")
    .lean();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (user.banned) return NextResponse.json({ error: "This account is not available." }, { status: 403 });
  const info = studentVerification(user);
  if (!info.restricted) return null;
  return NextResponse.json(
    {
      error:
        info.status === "rejected"
          ? "Your student card was not approved yet. Upload a clearer card photo from your profile to unlock posting, messaging and connections."
          : "Verification pending: an admin is reviewing your student card. You can browse Talaash now; posting, messaging and connections unlock after approval.",
      code: "STUDENT_VERIFICATION_PENDING",
    },
    { status: 403 },
  );
}

/** Student-card images: Cloudinary image URLs only, jpg/png/webp. */
export function studentCardUrlError(raw: unknown): string | null {
  const url = String(raw || "").trim();
  if (!url) return "Upload a clear photo of the front of your student card.";
  let parsed: URL;
  try { parsed = new URL(url); } catch { return "That student card photo could not be verified. Please upload it again."; }
  if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com") {
    return "Student card photo must be uploaded through Talaash.";
  }
  if (!/\.(jpe?g|png|webp)$/i.test(parsed.pathname)) {
    return "Student card must be a JPG, PNG or WebP photo.";
  }
  return null;
}

export function instituteKeyOf(institute: unknown): string {
  return String(institute || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Another account already using this roll number at this institute? */
export async function duplicateRollFlag(userId: unknown, institute: unknown, rollNumber: unknown): Promise<boolean> {
  const roll = String(rollNumber || "").trim().toUpperCase();
  const key = instituteKeyOf(institute);
  if (!roll || !key) return false;
  const rows = await User.find({ _id: { $ne: userId }, rollNumber: roll })
    .select("institute instituteKey").lean();
  return rows.some((r: Record<string, any>) => (r.instituteKey || instituteKeyOf(r.institute)) === key);
}

export const DUPLICATE_ROLL_ERROR =
  "This roll number is already registered at this institute. If this is your card, log in to your first account instead of making a new one.";

/** Fixed reject reasons so the student knows exactly what to fix. */
export const CARD_REJECT_REASONS: Record<string, string> = {
  blurry_photo: "The card photo is blurry. Upload a clear, straight photo of the front of your card.",
  old_card: "This card looks old or expired. Upload your current student card.",
  name_mismatch: "The name on the card does not match your profile name. Fix your profile name or upload your own card.",
  roll_mismatch: "The roll number on the card does not match the roll number you entered. Check it and submit again.",
};
