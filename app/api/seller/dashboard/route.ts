/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { EscrowOrder, Post, SavedPost } from "@/lib/server/models";
import { MarketOrder } from "@/lib/server/marketplace-models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";
import { serializeGig, sellerStats, serializeOrder, ORDER_POPULATE } from "@/lib/server/marketplace";

export async function GET() {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    await connectDb();
    const [gigs, orders, escrows] = await Promise.all([
      Post.find({ authorId: me.id, postType: "gig" }).sort({ createdAt: -1 }).populate("authorId", "name role avatarUrl companyName verified city institute headline bio createdAt").lean(),
      MarketOrder.find({ sellerId: me.id }).sort({ createdAt: -1 }).limit(30).populate(ORDER_POPULATE).lean(),
      EscrowOrder.find({ sellerId: me.id }).select("amountPkr status").lean(),
    ]);
    const stats = await sellerStats([me.id]);
    const sum = (status: string) => escrows.filter((e: any) => e.status === status).reduce((a: number, e: any) => a + e.amountPkr, 0);
    const savedCount = await SavedPost.countDocuments({ postId: { $in: gigs.map((g: any) => g._id) } });
    return NextResponse.json({
      earnings: { released_pkr: sum("released"), held_pkr: sum("funded"), pending_verification_pkr: sum("pending_verification") },
      rating: stats.get(me.id).rating, completed_orders: stats.get(me.id).completed_orders,
      active_orders: orders.filter((o: any) => ["pending_payment", "in_progress", "delivered", "revision_requested", "disputed"].includes(o.status)).length,
      gig_saves: savedCount,
      gigs: await Promise.all(gigs.map((g: any) => serializeGig(g, me.id, stats))),
      orders: orders.map(serializeOrder),
    });
  } catch (e) { return serverError(e, "GET /api/seller/dashboard"); }
}
