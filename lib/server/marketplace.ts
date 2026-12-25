/* eslint-disable @typescript-eslint/no-explicit-any */
import { defaultPackages, ratingSummary, type GigPackage } from "@/lib/marketplace";
import { serializeAuthor, toIso } from "@/lib/server/serialize";
import { Review, MarketOrder } from "@/lib/server/marketplace-models";
import { SavedPost } from "@/lib/server/models";

export function gigPackages(post: any): GigPackage[] {
  if (Array.isArray(post.packages) && post.packages.length)
    return post.packages.map((p: any) => ({ name: p.name, title: p.title || p.name, description: p.description || "", price_pkr: p.pricePkr, delivery_days: p.deliveryDays || 3, revisions: p.revisions ?? 1, features: p.features || [] }));
  return defaultPackages(post.price);
}
export async function sellerStats(sellerIds: string[]) {
  const [reviews, orders] = await Promise.all([
    Review.find({ sellerId: { $in: sellerIds } }).select("sellerId rating communication quality value").lean(),
    MarketOrder.find({ sellerId: { $in: sellerIds }, status: "completed" }).select("sellerId").lean(),
  ]);
  const map = new Map<string, any>();
  for (const id of sellerIds) {
    const mine = reviews.filter((r: any) => String(r.sellerId) === id);
    map.set(id, { rating: ratingSummary(mine as any), completed_orders: orders.filter((o: any) => String(o.sellerId) === id).length });
  }
  return map;
}
export async function serializeGig(post: any, meId: string | null, stats?: Map<string, any>) {
  const packages = gigPackages(post);
  const sellerId = String(post.authorId?._id || post.authorId);
  const st = stats?.get(sellerId) || (await sellerStats([sellerId])).get(sellerId);
  const saved = meId ? Boolean(await SavedPost.findOne({ userId: meId, postId: post._id }).select("_id").lean()) : false;
  return {
    id: String(post._id), title: post.title || "Untitled gig", description: post.body || "",
    category: post.category || "Programming & Tech", subcategory: post.subcategory || null,
    status: post.gigStatus || "active", skills: post.skills || [], search_tags: post.searchTags || [],
    media: (post.media || []).map((m: any) => ({ url: m.url, type: m.type || "image", name: m.name || null })).filter((m: any) => m.url),
    packages, from_price_pkr: Math.min(...packages.map((p) => p.price_pkr)),
    extras: (post.extras || []).map((e: any) => ({ title: e.title, price_pkr: e.pricePkr, extra_days: e.extraDays || 0 })),
    faqs: post.faqs || [], requirements: post.requirements || [],
    seller: { ...serializeAuthor(post.authorId), city: post.authorId?.city || null, institute: post.authorId?.institute || null, headline: post.authorId?.headline || null, joined_at: toIso(post.authorId?.createdAt), bio: post.authorId?.bio || null },
    rating: st.rating, completed_orders: st.completed_orders, saved,
    likes: (post.likes || []).length, created_at: toIso(post.createdAt),
  };
}
export function serializeOrder(o: any) {
  return {
    id: String(o._id), gig_id: String(o.gigId?._id || o.gigId), gig_title: o.gigId?.title || null,
    buyer: o.buyerId?._id ? serializeAuthor(o.buyerId) : { id: String(o.buyerId) },
    seller: o.sellerId?._id ? serializeAuthor(o.sellerId) : { id: String(o.sellerId) },
    package: o.packageSnapshot, extras: o.extrasSnapshot || [], total_pkr: o.totalPkr,
    requirement_answers: o.requirementAnswers || [], status: o.status,
    due_at: toIso(o.dueAt), delivered_at: toIso(o.deliveredAt), completed_at: toIso(o.completedAt),
    revisions_used: o.revisionsUsed || 0, delivery: o.delivery || null,
    dispute_reason: o.disputeReason || null,
    timeline: (o.timeline || []).map((t: any) => ({ event: t.event, note: t.note || null, at: toIso(t.at) })),
    created_at: toIso(o.createdAt),
  };
}
export const ORDER_POPULATE = [
  { path: "gigId", select: "title media" },
  { path: "buyerId", select: "name role avatarUrl companyName verified studentVerificationMethod studentVerificationStatus" },
  { path: "sellerId", select: "name role avatarUrl companyName verified studentVerificationMethod studentVerificationStatus" },
];
