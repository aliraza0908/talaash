import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { User } from "@/lib/server/models";
import { auditAdmin, requireAdmin, requireSuper } from "@/lib/server/admin-audit";
import {
  AdminInvite, ADMIN_PERMISSIONS, cleanPermissions, countSuperAdmins,
  effectiveLevel, grantAdmin, hashToken, newInviteToken,
} from "@/lib/server/admin-management";
import { isAdminEmail } from "@/lib/server/admin";
import { sendEmail } from "@/lib/server/email";
import { escapeHtml, siteUrl } from "@/lib/server/email-templates";

// Admin management (super admin only): list admins + pending invites,
// search users, grant/revoke admin access, invite by email.
// The last super admin can never be removed or demoted, and ADMIN_EMAIL
// accounts (Ali) are permanent super admins.
export async function GET(request: Request) {
  const { actor, error } = await requireAdmin();
  if (error) return error;
  const denied = requireSuper(actor);
  if (denied) return denied;
  await connectDb();
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const admins = await User.find({ role: "Admin" })
    .select("name email adminLevel adminPermissions banned adminAddedAt avatarUrl")
    .sort({ adminAddedAt: 1 }).lean() as Record<string, unknown>[];
  const invites = await AdminInvite.find({ status: "pending" })
    .select("email level permissions expiresAt createdAt").sort({ createdAt: -1 }).lean();
  let candidates: unknown[] = [];
  if (q.length >= 2) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    candidates = await User.find({ $or: [{ name: rx }, { email: rx }], role: { $ne: "Admin" } })
      .select("name email role avatarUrl banned").limit(10).lean();
  }
  await auditAdmin(actor, "admins_view", { request });
  return NextResponse.json({
    me: { id: String(actor._id), level: effectiveLevel(actor) },
    permissions: ADMIN_PERMISSIONS,
    admins: admins.map((a) => ({
      id: String(a._id), name: a.name, email: a.email,
      level: effectiveLevel(a as never), permissions: a.adminPermissions || [],
      banned: Boolean(a.banned), avatar_url: a.avatarUrl || null,
      permanent: isAdminEmail(a.email), added_at: a.adminAddedAt || null,
    })),
    invites: (invites as Record<string, unknown>[]).map((i) => ({
      id: String(i._id), email: i.email, level: i.level,
      permissions: i.permissions || [], expires_at: i.expiresAt,
    })),
    candidates: (candidates as Record<string, unknown>[]).map((c) => ({
      id: String(c._id), name: c.name, email: c.email, role: c.role,
      avatar_url: c.avatarUrl || null, banned: Boolean(c.banned),
    })),
  });
}

export async function POST(request: Request) {
  const { actor, error } = await requireAdmin();
  if (error) return error;
  const denied = requireSuper(actor);
  if (denied) return denied;
  await connectDb();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const level = body.level === "super" ? "super" : "admin";
  const permissions = cleanPermissions(body.permissions);
  const userId = typeof body.user_id === "string" ? body.user_id : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  let target = userId
    ? await User.findById(userId).select("name email banned").lean() as { _id: unknown; name?: string; email?: string; banned?: boolean } | null
    : email
      ? await User.findOne({ email }).select("name email banned").lean() as { _id: unknown; name?: string; email?: string; banned?: boolean } | null
      : null;

  if (target) {
    if (target.banned) return NextResponse.json({ error: "This account is banned. Unban it first." }, { status: 409 });
    await grantAdmin(target._id, level, permissions, actor._id);
    await auditAdmin(actor, "admin_granted", { targetType: "user", targetId: String(target._id), details: { level, permissions }, request });
    if (target.email) {
      await sendEmail(target.email, "You are now a Talaash admin",
        `<p>Hello ${escapeHtml(target.name || "")},</p><p>You have been given <strong>${level === "super" ? "super admin" : "admin"}</strong> access on Talaash.</p><p><a href="${siteUrl()}/admin">Open the admin dashboard</a></p>`,
        `You have been given ${level} admin access on Talaash. Open ${siteUrl()}/admin`);
    }
    return NextResponse.json({ ok: true, granted: true });
  }

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email or pick a user." }, { status: 400 });
  }
  const token = newInviteToken();
  await AdminInvite.updateMany({ email, status: "pending" }, { status: "revoked" });
  await AdminInvite.create({
    email, level, permissions, tokenHash: hashToken(token),
    invitedBy: actor._id, expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
  });
  await auditAdmin(actor, "admin_invited", { targetType: "invite", details: { level, permissions }, request });
  const link = `${siteUrl()}/auth?admin_invite=${token}`;
  const sent = await sendEmail(email, "You are invited to be a Talaash admin",
    `<p>Hello,</p><p>You have been invited to join Talaash as ${level === "super" ? "a super admin" : "an admin"}.</p><p>Create your account with this email address, then open the admin dashboard. The invite is valid for 7 days.</p><p><a href="${link}">Join Talaash</a></p>`,
    `You are invited to be a Talaash ${level} admin. Sign up with this email within 7 days: ${link}`);
  return NextResponse.json({ ok: true, invited: true, email_sent: sent.sent });
}

export async function PATCH(request: Request) {
  const { actor, error } = await requireAdmin();
  if (error) return error;
  const denied = requireSuper(actor);
  if (denied) return denied;
  await connectDb();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action || "");

  if (action === "revoke_invite") {
    await AdminInvite.findByIdAndUpdate(String(body.invite_id || ""), { status: "revoked" });
    await auditAdmin(actor, "admin_invite_revoked", { targetType: "invite", targetId: String(body.invite_id || ""), request });
    return NextResponse.json({ ok: true });
  }

  const targetId = String(body.user_id || "");
  const target = await User.findById(targetId)
    .select("name email role baseRole adminLevel").lean() as { _id: unknown; email?: string; role?: string; baseRole?: string; adminLevel?: string } | null;
  if (!target || target.role !== "Admin") {
    return NextResponse.json({ error: "That user is not an admin." }, { status: 404 });
  }
  if (isAdminEmail(target.email)) {
    return NextResponse.json({ error: "This is a permanent super admin account and cannot be changed here." }, { status: 409 });
  }
  const targetLevel = effectiveLevel(target as never);

  if (action === "revoke") {
    if (targetLevel === "super" && (await countSuperAdmins(targetId)) < 1) {
      return NextResponse.json({ error: "You cannot remove the last super admin." }, { status: 409 });
    }
    await User.findByIdAndUpdate(targetId, {
      role: target.baseRole || "Student", adminLevel: null,
      adminPermissions: [], adminAddedBy: null, adminAddedAt: null,
    });
    await auditAdmin(actor, "admin_revoked", { targetType: "user", targetId, details: { was: targetLevel }, request });
    return NextResponse.json({ ok: true });
  }

  if (action === "update") {
    const level = body.level === "super" ? "super" : "admin";
    if (targetLevel === "super" && level !== "super" && (await countSuperAdmins(targetId)) < 1) {
      return NextResponse.json({ error: "You cannot demote the last super admin." }, { status: 409 });
    }
    await grantAdmin(targetId, level, cleanPermissions(body.permissions), actor._id);
    await auditAdmin(actor, "admin_updated", { targetType: "user", targetId, details: { level }, request });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
