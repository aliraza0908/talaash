/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { EscrowOrder } from "@/lib/server/models";
import { MarketOrder, Review } from "@/lib/server/marketplace-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { serializeOrder, ORDER_POPULATE } from "@/lib/server/marketplace";
import { orderTransition, autoCompleteDue } from "@/lib/marketplace";
import { notify } from "@/lib/server/notify";
import { requireAdmin } from "@/lib/server/admin-audit";

async function load(id: string) {
  return MarketOrder.findById(id);
}
export async function GET(_r: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    if (!isValidId(params.id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    await connectDb();
    const order: any = await load(params.id);
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const isParty = [String(order.buyerId), String(order.sellerId)].includes(me.id);
    if (!isParty && !(await requireAdmin()).actor)
      return NextResponse.json({ error: "This order is private." }, { status: 403 });
    if (autoCompleteDue(order.status, order.deliveredAt)) {
      order.status = "completed"; order.completedAt = new Date();
      order.timeline.push({ event: "auto_completed", note: "Buyer did not respond within 3 days of delivery.", at: new Date() });
      await order.save();
      if (order.escrowId) await EscrowOrder.findByIdAndUpdate(order.escrowId, { status: "released" });
    }
    const row = await MarketOrder.findById(order._id).populate(ORDER_POPULATE).lean();
    const review = await Review.findOne({ orderId: order._id }).lean();
    return NextResponse.json({ order: serializeOrder(row), review: review ? { rating: review.rating, text: review.text || "" } : null, my_role: String(order.buyerId) === me.id ? "buyer" : String(order.sellerId) === me.id ? "seller" : "admin" });
  } catch (e) { return serverError(e, "GET /api/orders/[id]"); }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    if (!isValidId(params.id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const body = await readJson(request);
    const action = String(body.action || "");
    await connectDb();
    const order: any = await load(params.id);
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const actor = String(order.buyerId) === me.id ? "buyer" : String(order.sellerId) === me.id ? "seller" : (await requireAdmin()).actor ? "admin" : null;
    if (!actor) return NextResponse.json({ error: "This order is private." }, { status: 403 });

    if (action === "review") {
      if (actor !== "buyer" || order.status !== "completed")
        return NextResponse.json({ error: "Only the buyer can review a completed order." }, { status: 400 });
      const rating = Math.round(Number(body.rating));
      if (!(rating >= 1 && rating <= 5)) return NextResponse.json({ error: "Choose a rating from 1 to 5." }, { status: 400 });
      const sub = (v: any) => { const n = Math.round(Number(v)); return n >= 1 && n <= 5 ? n : undefined; };
      try {
        await Review.create({ orderId: order._id, gigId: order.gigId, sellerId: order.sellerId, buyerId: me.id, rating, communication: sub(body.communication), quality: sub(body.quality), value: sub(body.value), text: String(body.text || "").slice(0, 1500) });
      } catch { return NextResponse.json({ error: "You already reviewed this order." }, { status: 409 }); }
      await notify(String(order.sellerId), "review", `You received a ${rating}-star review.`, `/gigs/${order.gigId}`, me.id);
      return NextResponse.json({ ok: true });
    }
    if (action === "helpful") {
      const review: any = await Review.findOne({ orderId: order._id });
      if (!review) return NextResponse.json({ error: "No review yet." }, { status: 404 });
      const has = (review.helpfulBy || []).some((x: any) => String(x) === me.id);
      review.helpfulBy = has ? review.helpfulBy.filter((x: any) => String(x) !== me.id) : [...(review.helpfulBy || []), me.id];
      await review.save();
      return NextResponse.json({ ok: true, helpful_count: review.helpfulBy.length });
    }

    if (action === "pay") {
      if (actor !== "buyer" || order.status !== "pending_payment" || order.escrowId)
        return NextResponse.json({ error: "Payment is not due on this order." }, { status: 400 });
      const method = String(body.method || ""), tid = String(body.tid || "").trim();
      const payer = String(body.payer_number || "").replace(/[\s-]/g, "");
      if (method !== "jazzcash" && method !== "easypaisa") return NextResponse.json({ error: "Choose JazzCash or Easypaisa." }, { status: 400 });
      if (!/^[A-Za-z0-9-]{6,30}$/.test(tid)) return NextResponse.json({ error: "Enter a valid Transaction ID (TID)." }, { status: 400 });
      if (!/^03\d{9}$/.test(payer)) return NextResponse.json({ error: "Enter the number you paid from (03XX-XXXXXXX)." }, { status: 400 });
      if (await EscrowOrder.findOne({ tid }).select("_id").lean())
        return NextResponse.json({ error: "This Transaction ID has already been submitted." }, { status: 409 });
      const escrow = await EscrowOrder.create({ postId: order.gigId, buyerId: me.id, sellerId: order.sellerId, amountPkr: order.totalPkr, method, payerNumber: payer, tid });
      order.escrowId = escrow._id;
      order.timeline.push({ event: "payment_submitted", at: new Date() });
      await order.save();
      await notify(String(order.sellerId), "order", "Buyer submitted escrow payment for verification.", `/orders/${order._id}`, me.id);
      const row = await MarketOrder.findById(order._id).populate(ORDER_POPULATE).lean();
      return NextResponse.json({ order: serializeOrder(row) });
    }
    const allowed = order.packageSnapshot?.revisions ?? 1;
    const next = orderTransition(order.status, action, actor as any, order.revisionsUsed || 0, allowed);
    if (!next) return NextResponse.json({ error: action === "revision" ? "No revisions left on this package." : "That action is not available for this order right now." }, { status: 400 });
    if (action === "deliver") {
      const message = String(body.message || "").trim();
      if (message.length < 10) return NextResponse.json({ error: "Write a delivery note (at least 10 characters)." }, { status: 400 });
      order.delivery = { message: message.slice(0, 3000), files: (Array.isArray(body.files) ? body.files : []).slice(0, 6).map((f: any) => ({ url: String(f.url || "").slice(0, 500), name: String(f.name || "").slice(0, 160) })).filter((f: any) => /^https:\/\//.test(f.url)) };
      order.deliveredAt = new Date();
    }
    if (action === "revision") order.revisionsUsed = (order.revisionsUsed || 0) + 1;
    if (action === "dispute") order.disputeReason = String(body.reason || "").slice(0, 1000);
    order.status = next;
    if (next === "completed") { order.completedAt = new Date(); if (order.escrowId) await EscrowOrder.findByIdAndUpdate(order.escrowId, { status: "released" }); }
    if (next === "cancelled" && order.escrowId) await EscrowOrder.findByIdAndUpdate(order.escrowId, { status: "refunded" });
    order.timeline.push({ event: action, note: String(body.note || body.reason || "").slice(0, 500) || undefined, at: new Date() });
    await order.save();
    const other = actor === "buyer" ? String(order.sellerId) : String(order.buyerId);
    await notify(other, "order", `Order update: ${next.replace(/_/g, " ")}.`, `/orders/${order._id}`, me.id);
    const row = await MarketOrder.findById(order._id).populate(ORDER_POPULATE).lean();
    return NextResponse.json({ order: serializeOrder(row) });
  } catch (e) { return serverError(e, "PATCH /api/orders/[id]"); }
}
