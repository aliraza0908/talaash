/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { EscrowOrder, Post, User } from "@/lib/server/models";
import { MarketOrder } from "@/lib/server/marketplace-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { gigPackages, serializeOrder, ORDER_POPULATE } from "@/lib/server/marketplace";
import { autoCompleteDue } from "@/lib/marketplace";
import { verificationGate } from "@/lib/server/student-verification";
import { notify } from "@/lib/server/notify";

export async function GET(request: Request) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized("Sign in to see your orders.");
    await connectDb();
    // Auto-complete delivered orders the buyer left silent for 3 days.
    const stale = await MarketOrder.find({ status: "delivered" }).limit(50);
    for (const o of stale) if (autoCompleteDue(o.status, o.deliveredAt)) {
      o.status = "completed"; o.completedAt = new Date();
      o.timeline.push({ event: "auto_completed", note: "Buyer did not respond within 3 days of delivery.", at: new Date() });
      await o.save();
      if (o.escrowId) await EscrowOrder.findByIdAndUpdate(o.escrowId, { status: "released" });
      await notify(String(o.sellerId), "order", "Your delivered order auto-completed and escrow was released.", `/orders/${o._id}`, String(o.buyerId));
    }
    const role = new URL(request.url).searchParams.get("role");
    const filter = role === "seller" ? { sellerId: me.id } : role === "buyer" ? { buyerId: me.id } : { $or: [{ buyerId: me.id }, { sellerId: me.id }] };
    const rows = await MarketOrder.find(filter).sort({ createdAt: -1 }).limit(60).populate(ORDER_POPULATE).lean();
    return NextResponse.json({ orders: rows.map(serializeOrder) });
  } catch (e) { return serverError(e, "GET /api/orders"); }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized("Sign in to place an order.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const gigId = String(body.gig_id || "");
    if (!isValidId(gigId)) return NextResponse.json({ error: "Invalid gig." }, { status: 400 });
    const method = String(body.method || ""), tid = String(body.tid || "").trim();
    const payer = String(body.payer_number || "").replace(/[\s-]/g, "");
    if (method !== "jazzcash" && method !== "easypaisa") return NextResponse.json({ error: "Choose JazzCash or Easypaisa." }, { status: 400 });
    if (!/^[A-Za-z0-9-]{6,30}$/.test(tid)) return NextResponse.json({ error: "Enter a valid Transaction ID (TID) from your receipt." }, { status: 400 });
    if (!/^03\d{9}$/.test(payer)) return NextResponse.json({ error: "Enter the number you paid from (03XX-XXXXXXX)." }, { status: 400 });
    await connectDb();
    const [gig, buyer]: any[] = await Promise.all([
      Post.findOne({ _id: gigId, postType: "gig" }).lean(),
      User.findById(me.id).select("banned emailVerified").lean(),
    ]);
    if (!gig) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    if ((gig.gigStatus || "active") !== "active") return NextResponse.json({ error: "This gig is not accepting orders right now." }, { status: 400 });
    if (!buyer || buyer.banned || !buyer.emailVerified) return NextResponse.json({ error: "Verify your email before ordering." }, { status: 403 });
    const sellerId = String(gig.authorId);
    if (sellerId === me.id) return NextResponse.json({ error: "You cannot order your own gig." }, { status: 400 });
    const packages = gigPackages(gig);
    const pkg = packages.find((p) => p.name === body.package) || packages[0];
    const chosenExtras = (gig.extras || []).filter((e: any) => (Array.isArray(body.extras) ? body.extras : []).includes(e.title))
      .map((e: any) => ({ title: e.title, price_pkr: e.pricePkr, extra_days: e.extraDays || 0 }));
    const total = pkg.price_pkr + chosenExtras.reduce((a: number, e: any) => a + e.price_pkr, 0);
    const answers = (gig.requirements || []).map((q: string, i: number) => ({ question: q, answer: String((body.requirement_answers || [])[i] || "").slice(0, 2000) }));
    if (answers.some((a: any) => !a.answer.trim())) return NextResponse.json({ error: "Answer all of the seller's requirement questions." }, { status: 400 });
    if (await EscrowOrder.findOne({ tid }).select("_id").lean())
      return NextResponse.json({ error: "This Transaction ID has already been submitted." }, { status: 409 });
    const escrow = await EscrowOrder.create({ postId: gigId, buyerId: me.id, sellerId, amountPkr: total, method, payerNumber: payer, tid });
    const days = pkg.delivery_days + chosenExtras.reduce((a: number, e: any) => a + e.extra_days, 0);
    const order = await MarketOrder.create({
      gigId, buyerId: me.id, sellerId, escrowId: escrow._id, packageSnapshot: pkg,
      extrasSnapshot: chosenExtras, totalPkr: total, requirementAnswers: answers,
      status: "pending_payment", dueAt: new Date(Date.now() + days * 86400000),
      timeline: [{ event: "order_placed", note: `${pkg.name} package, PKR ${total.toLocaleString("en-US")} submitted for verification.`, at: new Date() }],
    });
    await notify(sellerId, "order", `New order for "${gig.title || "your gig"}" (${pkg.name}). Start work after payment is verified.`, `/orders/${order._id}`, me.id);
    const row = await MarketOrder.findById(order._id).populate(ORDER_POPULATE).lean();
    return NextResponse.json({ order: serializeOrder(row) }, { status: 201 });
  } catch (e) { return serverError(e, "POST /api/orders"); }
}
