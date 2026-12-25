import mongoose, { Schema, models, model } from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "./db";
import { User } from "./models";
import { ensureAdmin } from "./admin";
import { effectiveLevel, hasPermission, type AdminPermission } from "./admin-management";
import { getAuthUser, unauthorized } from "./http";

// Admin authority + audit trail (25 Dec 2026).
//
// Every admin surface (dashboard, data center, export, student-card view)
// goes through requireAdmin(): a live DB check, so a demoted or banned
// admin's JWT stops working immediately, and ADMIN_EMAIL accounts are
// promoted by ensureAdmin() exactly as before.
//
// Every admin view/action/export writes an AdminAuditLog row via
// auditAdmin(). Audit details must never carry raw PII (no search text,
// no emails of targets, no card URLs) — ids, counts and filter names only.

const adminAuditLogSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    adminEmail: { type: String, maxlength: 200, index: true },
    action: { type: String, required: true, maxlength: 80, index: true },
    targetType: { type: String, maxlength: 40, index: true },
    targetId: { type: String, maxlength: 80, index: true },
    details: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, maxlength: 80 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog =
  models.AdminAuditLog || model("AdminAuditLog", adminAuditLogSchema);

export type AdminActor = {
  _id: unknown;
  name?: string;
  email?: string;
  role?: string;
  banned?: boolean;
  adminLevel?: string | null;
  adminPermissions?: string[];
  baseRole?: string | null;
};

export type RequireAdminResult =
  | { me: { id: string; role: string | null }; actor: AdminActor; error?: undefined }
  | { me?: undefined; actor?: undefined; error: NextResponse };

/**
 * Shared admin gate. Returns { me, actor } for a live-verified admin,
 * or { error } with a 401 (signed out) / 403 (not an admin) response.
 */
export async function requireAdmin(): Promise<RequireAdminResult> {
  const me = await getAuthUser();
  if (!me) return { error: unauthorized() };
  await connectDb();
  const actor = (await User.findById(me.id)
    .select("name email role banned adminLevel adminPermissions baseRole")
    .lean()) as AdminActor | null;
  if (!actor || !(await ensureAdmin(actor))) {
    return {
      error: NextResponse.json({ error: "Admin access only." }, { status: 403 }),
    };
  }
  return { me, actor };
}

function requestIp(request?: Request): string | undefined {
  if (!request) return undefined;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 80) || undefined;
  return request.headers.get("x-real-ip")?.slice(0, 80) || undefined;
}

/**
 * Write one audit row. Never throws: an audit-store failure is logged
 * server-side but must not break the admin action it describes.
 */
export async function auditAdmin(
  actor: { id?: string; _id?: unknown; email?: unknown },
  action: string,
  options: {
    targetType?: string;
    targetId?: string | null;
    details?: Record<string, unknown>;
    request?: Request;
  } = {},
): Promise<void> {
  try {
    const adminId = actor.id || (actor._id ? String(actor._id) : "");
    if (!adminId || !mongoose.isValidObjectId(adminId)) return;
    await connectDb();
    await AdminAuditLog.create({
      adminId,
      adminEmail: typeof actor.email === "string" ? actor.email : undefined,
      action: action.slice(0, 80),
      targetType: options.targetType?.slice(0, 40),
      targetId: options.targetId ? String(options.targetId).slice(0, 80) : undefined,
      details: options.details || {},
      ip: requestIp(options.request),
    });
  } catch (error) {
    console.error("[admin-audit] failed to write audit log", action, error);
  }
}

/** 403 response unless the actor is a super admin. */
export function requireSuper(actor: AdminActor): NextResponse | null {
return effectiveLevel(actor) === "super"
    ? null
    : NextResponse.json({ error: "Only a super admin can manage admins." }, { status: 403 });
}

/** 403 response unless the actor holds the permission (super holds all). */
export function requirePermission(actor: AdminActor, permission: AdminPermission): NextResponse | null {
  return hasPermission(actor, permission)
    ? null
    : NextResponse.json({ error: "Your admin role does not include this permission." }, { status: 403 });
}
