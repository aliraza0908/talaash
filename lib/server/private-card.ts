import crypto from "crypto";
import { PrivateUpload } from "./models";

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
export function detectImageType(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0,4).toString() === "RIFF" && buf.subarray(8,12).toString() === "WEBP") return "image/webp";
  return null;
}
/** Verify an unclaimed private card upload by id+token. Server-authoritative:
 * a fake/guessed reference or a public URL never passes. */
export async function findClaimableCard(uploadId: unknown, token: unknown) {
  const id = String(uploadId || ""); const tok = String(token || "");
  if (!/^[a-f0-9]{24}$/i.test(id) || tok.length < 32) return null;
  const row = await PrivateUpload.findById(id);
  if (!row || row.claimedBy) return null;
  if (row.tokenHash !== hashToken(tok)) return null;
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;
  return row;
}
export async function claimCard(row: any, userId: unknown) {
  row.claimedBy = userId; row.expiresAt = null; await row.save();
}
