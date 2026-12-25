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
}): Promise<boolean> {
  if (user.banned) return false;
  if (user.role === "Admin") return true;
  if (!isAdminEmail(user.email)) return false;
  await User.findByIdAndUpdate(user._id, { role: "Admin", verified: true });
  user.role = "Admin";
  return true;
}
