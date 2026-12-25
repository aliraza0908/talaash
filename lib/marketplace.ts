// Fiverr-style marketplace logic (pure, shared by web UI + API + tests).
// Real data only: ratings come from completed-order reviews, counts from
// the database. A seller with no reviews is "New seller", never 5.0.

export const GIG_CATEGORIES = [
  "Graphics & Design", "Digital Marketing", "Writing & Translation",
  "Video & Animation", "Programming & Tech", "AI Services",
  "Business", "Music & Audio", "Data", "Photography",
] as const;

export type GigPackage = {
  name: "Basic" | "Standard" | "Premium";
  title: string; description: string; price_pkr: number;
  delivery_days: number; revisions: number; features: string[];
};
export type GigExtra = { title: string; price_pkr: number; extra_days: number };
export type GigFaq = { question: string; answer: string };

/** Existing gigs (single price) migrate to three packages by default. */
export function defaultPackages(price: number | null | undefined): GigPackage[] {
  const base = Math.max(500, Math.round(price || 2000));
  return [
    { name: "Basic", title: "Starter", description: "The core service, done well.", price_pkr: base, delivery_days: 3, revisions: 1, features: ["Core deliverable", "1 revision"] },
    { name: "Standard", title: "Most popular", description: "More scope and polish.", price_pkr: Math.round(base * 1.8), delivery_days: 5, revisions: 2, features: ["Everything in Basic", "Extra polish", "2 revisions"] },
    { name: "Premium", title: "Complete", description: "Full scope with priority support.", price_pkr: Math.round(base * 3), delivery_days: 7, revisions: 3, features: ["Everything in Standard", "Priority support", "3 revisions"] },
  ];
}

export function fromPrice(packages: GigPackage[], fallback?: number | null): number {
  const prices = packages.map((p) => p.price_pkr).filter((n) => n > 0);
  return prices.length ? Math.min(...prices) : Math.max(0, fallback || 0);
}

export type ReviewLike = { rating: number; communication?: number; quality?: number; value?: number };
export function ratingSummary(reviews: ReviewLike[]) {
  if (!reviews.length) return { average: null as number | null, count: 0, communication: null as number | null, quality: null as number | null, value: null as number | null };
  const avg = (key: keyof ReviewLike) => {
    const vals = reviews.map((r) => r[key]).filter((v): v is number => typeof v === "number" && v > 0);
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
  };
  return { average: avg("rating"), count: reviews.length, communication: avg("communication"), quality: avg("quality"), value: avg("value") };
}

export const ORDER_STATUSES = ["pending_payment", "in_progress", "delivered", "revision_requested", "completed", "cancelled", "disputed"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_LABELS: Record<OrderStatus, string> = {
  pending_payment: "Waiting for payment verification", in_progress: "In progress",
  delivered: "Delivered — review it", revision_requested: "Revision requested",
  completed: "Completed", cancelled: "Cancelled", disputed: "In dispute (admin reviewing)",
};
/** Who may do what. Returns next status or null when not allowed. */
export function orderTransition(status: OrderStatus, action: string, actor: "buyer" | "seller" | "admin" | "system", revisionsUsed = 0, revisionsAllowed = 1): OrderStatus | null {
  if (action === "fund" && status === "pending_payment" && (actor === "admin" || actor === "system")) return "in_progress";
  if (action === "deliver" && actor === "seller" && (status === "in_progress" || status === "revision_requested")) return "delivered";
  if (action === "revision" && actor === "buyer" && status === "delivered" && revisionsUsed < revisionsAllowed) return "revision_requested";
  if (action === "accept" && actor === "buyer" && status === "delivered") return "completed";
  if (action === "auto_complete" && actor === "system" && status === "delivered") return "completed";
  if (action === "dispute" && (actor === "buyer" || actor === "seller") && ["in_progress", "delivered", "revision_requested"].includes(status)) return "disputed";
  if (action === "cancel" && actor === "admin" && status !== "completed") return "cancelled";
  if (action === "resolve_complete" && actor === "admin" && status === "disputed") return "completed";
  if (action === "resolve_refund" && actor === "admin" && status === "disputed") return "cancelled";
  return null;
}
/** Delivered orders auto-complete 3 days after delivery if buyer is silent. */
export function autoCompleteDue(status: string, deliveredAt: string | Date | null | undefined, now = Date.now()): boolean {
  if (status !== "delivered" || !deliveredAt) return false;
  return now - new Date(deliveredAt).getTime() >= 3 * 24 * 3600 * 1000;
}
export function countdownLabel(dueAt: string | Date | null | undefined, now = Date.now()): string {
  if (!dueAt) return "";
  const ms = new Date(dueAt).getTime() - now;
  if (ms <= 0) return "Due now";
  const days = Math.floor(ms / 86400000), hours = Math.floor((ms % 86400000) / 3600000);
  return days > 0 ? `${days}d ${hours}h left` : `${hours}h left`;
}
export const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString("en-US")}`;
