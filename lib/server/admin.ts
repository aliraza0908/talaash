import { User } from "./models";

/**
 * Admin access without manual database edits.
 * ADMIN_EMAIL in Vercel holds one email or a comma-separated list.
 * A signed-in, email-verified user whose email matches is an admin and
 * is promoted to role "Admin" in the database on first check, so every
 * existing role check (dashboard, post delete) works as-is.
 */
export function adminEmails(): string[] {
  return String(process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: unknown): boolean {
  return (
    typeof email === "string" &&
    adminEmails().includes(email.trim().toLowerCase())
  );
}

/** True if the user is admin by role or ADMIN_EMAIL; promotes if needed. */
export async function ensureAdmin(user: {
  _id: unknown;
  email?: unknown;
  role?: unknown;
  banned?: unknown;
  adminLevel?: unknown;
  baseRole?: unknown;
}): Promise<boolean> {
  if (user.banned) return false;
  if (isAdminEmail(user.email)) {
    // ADMIN_EMAIL accounts (Ali) are super admins; backfill level once.
    if (user.role !== "Admin" || user.adminLevel !== "super") {
      const baseRole = user.baseRole || (user.role && user.role !== "Admin" ? user.role : "Student");
      await User.findByIdAndUpdate(user._id, { role: "Admin", baseRole, adminLevel: "super", verified: true });
      user.role = "Admin"; user.adminLevel = "super";
    }
    return true;
  }
  if (user.role === "Admin") return true;
  // Pending admin invite for this email? Accept it on first admin check
  // after signup/verification.
  if (typeof user.email === "string") {
    const { AdminInvite, grantAdmin, cleanPermissions } = await import("./admin-management");
    const invite = await AdminInvite.findOne({
      email: user.email.trim().toLowerCase(), status: "pending",
      expiresAt: { $gt: new Date() },
    }).lean() as { _id: unknown; level?: string; permissions?: unknown; invitedBy?: unknown } | null;
    if (invite) {
      await grantAdmin(user._id, invite.level === "super" ? "super" : "admin",
        cleanPermissions(invite.permissions), invite.invitedBy);
      await AdminInvite.findByIdAndUpdate(invite._id, { status: "accepted" });
      user.role = "Admin";
      return true;
    }
  }
  return false;
}
