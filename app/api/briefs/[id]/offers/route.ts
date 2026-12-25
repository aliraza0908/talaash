/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post } from "@/lib/server/models";
import { Brief, BriefOffer, MarketOrder } from "@/lib/server/marketplace-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { verificationGate } from "@/lib/server/student-verification";
import { notify } from "@/lib/server/notify";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    if (!isValidId(params.id)) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    const body = await readJson(request);
    const price = Math.round(Number(body.price_pkr)), days = Math.round(Number(body.delivery_days));
    const message = String(body.message || "").trim();
    if (!(price >= 100) || !(days >= 1 && days <= 90) || message.length < 20)
      return NextResponse.json({ error: "Offer needs a price (PKR 100+), delivery days, and a message (20+ characters)." }, { status: 400 });
    await connectDb();
    const brief: any = await Brief.findById(params.id).lean();
    if (!brief || brief.status !== "open") return NextResponse.json({ error: "This request is closed." }, { status: 400 });
    if (String(brief.buyerId) === me.id) return NextResponse.json({ error: "You cannot offer on your own request." }, { status: 400 });
    try {
      const offer = await BriefOffer.create({ briefId: params.id, sellerId: me.id, pricePkr: price, deliveryDays: days, message: message.slice(0, 2000) });
      await notify(String(brief.buyerId), "brief", `New offer on "${brief.title}": PKR ${price.toLocaleString("en-US")} in ${days} days.`, "/briefs", me.id);
      return NextResponse.json({ offer: { id: String(offer._id) } }, { status: 201 });
    } catch { return NextResponse.json({ error: "You already sent an offer for this request." }, { status: 409 }); }
  } catch (e) { return serverError(e, "POST /api/briefs/[id]/offers"); }
}

/** Buyer accepts an offer: creates an order (pending payment) on the
 *  seller's first active gig, or a request post if they have none. */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    if (!isValidId(params.id)) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    const body = await readJson(request);
    await connectDb();
    const brief: any = await Brief.findById(params.id);
    if (!brief || String(brief.buyerId) !== me.id) return NextResponse.json({ error: "Only the buyer can accept an offer." }, { status: 403 });
    const offer: any = await BriefOffer.findOne({ _id: body.offer_id, briefId: params.id });
    if (!offer || offer.status !== "pending") return NextResponse.json({ error: "Offer not available." }, { status: 400 });
    let gig: any = await Post.findOne({ authorId: offer.sellerId, postType: "gig", gigStatus: "active" }).lean();
    if (!gig) gig = await Post.create({ authorId: offer.sellerId, postType: "gig", title: brief.title, body: brief.description, price: offer.pricePkr, category: brief.category });
    const order = await MarketOrder.create({
      gigId: gig._id, buyerId: me.id, sellerId: offer.sellerId, briefId: brief._id,
      packageSnapshot: { name: "Basic", title: "Custom offer", description: offer.message, price_pkr: offer.pricePkr, delivery_days: offer.deliveryDays, revisions: 1, features: [] },
      totalPkr: offer.pricePkr, status: "pending_payment",
      dueAt: new Date(Date.now() + offer.deliveryDays * 86400000),
      timeline: [{ event: "offer_accepted", note: "Pay via JazzCash/Easypaisa escrow to start.", at: new Date() }],
    });
    offer.status = "accepted"; await offer.save();
    brief.status = "closed"; await brief.save();
    await notify(String(offer.sellerId), "brief", `Your offer on "${brief.title}" was accepted.`, `/orders/${order._id}`, me.id);
    return NextResponse.json({ order_id: String(order._id) });
  } catch (e) { return serverError(e, "PATCH /api/briefs/[id]/offers"); }
}
