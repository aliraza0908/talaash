import crypto from "crypto";
import bcrypt from "bcryptjs";
import { connectDb } from "./db";
import { OtpCode } from "./models";
import { sendOtpEmail } from "./email";

const EXPIRY_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;

/** Create + email a fresh 6-digit code. Rate limited to 1 per minute per email. */
export async function issueOtp(email: string, purpose: "signup" | "login" | "reset" | "delete" = "signup") {
  await connectDb();
  const normalized = email.toLowerCase();
  const recent = await OtpCode.findOne({ email: normalized, purpose }).sort({ createdAt: -1 });
  if (recent && Date.now() - new Date(recent.createdAt).getTime() < RESEND_COOLDOWN_MS) {
    return { sent: false, error: "Please wait a minute before requesting another code." };
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await OtpCode.deleteMany({ email: normalized, purpose });
  await OtpCode.create({ email: normalized, purpose, codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + EXPIRY_MS) });
  const result = await sendOtpEmail(normalized, code, purpose);
  if (!result.sent) await OtpCode.deleteMany({ email: normalized, purpose });
  return result;
}

/** Verify a code: hashed at rest, 10-minute expiry, max 5 attempts, single use. */
export async function verifyOtp(email: string, code: string, purpose: "signup" | "login" | "reset" | "delete" = "signup") {
  await connectDb();
  const normalized = email.toLowerCase();
  const record = await OtpCode.findOne({ email: normalized, purpose }).sort({ createdAt: -1 });
  if (!record || record.expiresAt.getTime() < Date.now()) return { ok: false, error: "That code has expired. Request a fresh code." };
  if (record.attempts >= MAX_ATTEMPTS) return { ok: false, error: "Too many wrong attempts. Request a fresh code." };
  const match = await bcrypt.compare(code, record.codeHash);
  if (!match) { record.attempts += 1; await record.save(); return { ok: false, error: "That code is incorrect." }; }
  await OtpCode.deleteMany({ email: normalized, purpose });
  return { ok: true };
}
