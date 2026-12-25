// Permanent account deletion — shared pure logic (web UI + API + tests).
// English only. No grace period: Ali's rule is permanent deletion from
// the database everywhere, with one honest exception — a completed
// order/escrow ledger row is kept anonymized (amount, TID, status)
// because the other party and payment reconciliation need it. It holds
// no name, email, phone, roll number or message text.

export const DELETE_CONFIRMATION = "DELETE";

/** Order states that mean money or work is still in flight. */
export const ACTIVE_ORDER_STATUSES = [
  "pending_payment",
  "in_progress",
  "delivered",
  "revision_requested",
  "disputed",
] as const;

/** Escrow states that mean money is held or awaiting verification. */
export const ACTIVE_ESCROW_STATUSES = ["pending_verification", "funded"] as const;

export type DeletionBlockerCounts = {
  activeOrders: number;
  activeEscrow: number;
  isAdmin: boolean;
};

/** Clear, user-facing reasons deletion cannot run yet. Empty = allowed. */
export function deletionBlockers(counts: DeletionBlockerCounts): string[] {
  const blockers: string[] = [];
  if (counts.isAdmin) {
    blockers.push(
      "Admin accounts cannot delete themselves, so the platform is never left without an admin. Ask another admin to remove your admin access first.",
    );
  }
  if (counts.activeEscrow > 0) {
    blockers.push(
      `You have ${counts.activeEscrow} escrow payment${counts.activeEscrow === 1 ? "" : "s"} still held or awaiting verification. Resolve ${counts.activeEscrow === 1 ? "it" : "them"} first — money in escrow cannot be deleted.`,
    );
  }
  if (counts.activeOrders > 0) {
    blockers.push(
      `You have ${counts.activeOrders} active order${counts.activeOrders === 1 ? "" : "s"} (paid, in progress, delivered, in revision, or disputed). Complete or cancel ${counts.activeOrders === 1 ? "it" : "them"} first, then delete your account.`,
    );
  }
  return blockers;
}

export function isDeleteConfirmation(value: unknown): boolean {
  return typeof value === "string" && value.trim() === DELETE_CONFIRMATION;
}

/** What the settings page promises — kept in sync with the API engine. */
export const accountDeletionRemoves = [
  "Your sign-in account and full profile (name, email, phone, roll number)",
  "Your student card photo (private storage) and verification record",
  "Your posts, gigs, projects, opportunities and buyer requests",
  "Your applications, saved items, connections and follows",
  "Your messages and conversations, notifications and referrals",
  "Reviews, endorsements, profile views and search history involving you",
  "Your comments, likes, reactions and poll votes on other people's posts",
  "Uploaded photos and files are queued for permanent media deletion",
] as const;

export const accountDeletionRetains = [
  "Completed or cancelled orders and escrow, anonymized: amount, transaction ID and status only — no name, email, phone or message text. This ledger is required for payment reconciliation and dispute history.",
  "One audit line that an account was deleted, with counts only and no personal details.",
] as const;
