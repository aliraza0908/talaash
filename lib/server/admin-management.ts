import mongoose, { Schema, models, model } from "mongoose";
import crypto from "crypto";
import { User } from "./models";
import { isAdminEmail } from "./admin";

export const ADMIN_PERMISSIONS = [
  "verification", "moderation", "escrow", "opportunities",
  "referrals", "data_center", "data_export",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export const DEFAULT_ADMIN_PERMISSIONS: AdminPermission[] = [
  "verification", "moderation", "escrow", "opportunities", "referrals",
];

const inviteSchema = new Schema({
  email: { type: String, required: true, lowercase: true, index: true, maxlength: 200 },
  level: { type: String, enum: ["super", "admin"], default: "admin" },
  permissions: { type: [{ type: String, maxlength: 40 }], default: [] },
  tokenHash: { type: String, required: true },
  invitedBy: { type: Schema.Types.ObjectId, ref: "User" },
  status: { type: String, enum: ["pending", "accepted", "revoked"], default: "pending", index: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
export const AdminInvite = models.AdminInvite || model("AdminInvite", inviteSchema);

export function cleanPermissions(input: unknown): AdminPermission[] {
  if (!Array.isArray(input)) return [...DEFAULT_ADMIN_PERMISSIONS];
  return ADMIN_PERMISSIONS.filter((p) => input.includes(p));
}
export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
export function newInviteToken() { return crypto.randomBytes(32).toString("hex"); }

/** Effective level: ADMIN_EMAIL accounts are always super admins (Ali). */
export function effectiveLevel(user: { email?: unknown; role?: unknown; adminLevel?: unknown }): "super" | "admin" | null {
  if (isAdminEmail(user.email)) return "super";
  if (user.role !== "Admin") return null;
  return user.adminLevel === "super" ? "super" : "admin";
}
export function hasPermission(user: { email?: unknown; role?: unknown; adminLevel?: unknown; adminPermissions?: unknown }, permission: AdminPermission): boolean {
  const level = effectiveLevel(user);
  if (!level) return false;
  if (level === "super") return true;
  const perms = Array.isArray(user.adminPermissions) && user.adminPermissions.length
    ? user.adminPermissions : DEFAULT_ADMIN_PERMISSIONS;
  return perms.includes(permission);
}

/** Promote a user, preserving their original role for later revocation. */
export async function grantAdmin(userId: unknown, level: "super" | "admin", permissions: AdminPermission[], addedBy: unknown) {
  const user = await User.findById(userId).select("role baseRole").lean() as { role?: string; baseRole?: string } | null;
  if (!user) return null;
  const baseRole = user.baseRole || (user.role && user.role !== "Admin" ? user.role : "Student");
  return User.findByIdAndUpdate(userId, {
    role: "Admin", baseRole, adminLevel: level,
    adminPermissions: level === "super" ? [...ADMIN_PERMISSIONS] : permissions,
    adminAddedBy: addedBy, adminAddedAt: new Date(), verified: true,
  }, { new: true }).select("name email role adminLevel adminPermissions banned").lean();
}

export async function countSuperAdmins(excludeId?: string): Promise<number> {
  const supers = await User.find({ role: "Admin", adminLevel: "super", banned: { $ne: true } }).select("_id email").lean() as { _id: unknown; email?: string }[];
  const ids = new Set(supers.map((u) => String(u._id)));
  // ADMIN_EMAIL super admins count even before their adminLevel is backfilled.
  const envSupers = await User.find({ banned: { $ne: true } }).select("_id email").lean() as { _id: unknown; email?: string }[];
  for (const u of envSupers) if (isAdminEmail(u.email)) ids.add(String(u._id));
  if (excludeId) ids.delete(excludeId);
  return ids.size;
}
export { mongoose };
