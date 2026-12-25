// Manual JazzCash / Easypaisa escrow (same account as the Talaash app,
// confirmed by Ali). There is no card gateway: the buyer sends the
// amount to this number, submits the Transaction ID (TID) on the gig,
// and a Talaash admin verifies it before the escrow is marked funded.
export const ESCROW_NUMBER_DISPLAY = "0333-6868936";
export const ESCROW_ACCOUNT_TITLE = "Muhammad Ali Raza";
export const PAYMENT_METHODS = [
  { value: "jazzcash", label: "JazzCash" },
  { value: "easypaisa", label: "Easypaisa" },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];
export function paymentMethodLabel(value: string): string {
  return PAYMENT_METHODS.find((m) => m.value === value)?.label || "Manual payment";
}
export const ESCROW_STATUS_LABELS: Record<string, string> = {
  pending_verification: "Pending verification",
  funded: "Funded (held in escrow)",
  released: "Released to seller",
  refunded: "Refunded to buyer",
  rejected: "Rejected",
};
