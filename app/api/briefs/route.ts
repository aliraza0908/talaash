/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Brief, BriefOffer } from "@/lib/server/marketplace-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { serializeAuthor, toIso } from "@/lib/server/serialize";
import { GIG_CATEGORIES } from "@/lib/marketplace";
import { verificationGate } from "@/lib/server/student-verification";

export async function GET() {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized("Sign in to see buyer requests.");
    await connectDb();
    const rows = await Brief.find({ status: "open" }).sort({ createdAt: -1 }).limit(50)
      .populate("buyerId", "name role avatarUrl companyName verified").lean();
    const offers = await BriefOffer.find({ briefId: { $in: rows.map((r: any) => r._id) } })
      .populate("sellerId", "name role avatarUrl companyName verified").lean();
    return NextResponse.json({ briefs: rows.map((b: any) => ({
      id: String(b._id), buyer: serializeAuthor(b.buyerId), mine: String(b.buyerId?._id || b.buyerId) === me.id,
      title: b.title, description: b.description, category: b.category || null,
      budget_pkr: b.budgetPkr || null, deadline_days: b.deadlineDays || null, skills: b.skills || [],
      created_at: toIso(b.createdAt),
      offers: offers.filter((o: any) => String(o.briefId) === String(b._id)).map((o: any) => ({
        id: String(o._id), seller: serializeAuthor(o.sellerId), price_pkr: o.pricePkr,
        delivery_days: o.deliveryDays, message: o.message, status: o.status,
        mine: String(o.sellerId?._id || o.sellerId) === me.id,
      })),
    })) });
  } catch (e) { return serverError(e, "GET /api/briefs"); }
}
export async function POST(request: Request) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const title = String(body.title || "").trim(), description = String(body.description || "").trim();
    if (title.length < 10 || description.length < 30)
      return NextResponse.json({ error: "Write a clear title and describe what you need (30+ characters)." }, { status: 400 });
    await connectDb();
    const brief = await Brief.create({
      buyerId: me.id, title: title.slice(0, 120), description: description.slice(0, 3000),
      category: (GIG_CATEGORIES as readonly string[]).includes(body.category) ? body.category : undefined,
      budgetPkr: Math.round(Number(body.budget_pkr)) >= 100 ? Math.round(Number(body.budget_pkr)) : undefined,
      deadlineDays: Math.round(Number(body.deadline_days)) >= 1 ? Math.round(Number(body.deadline_days)) : undefined,
      skills: (Array.isArray(body.skills) ? body.skills : []).slice(0, 10).map((s: any) => String(s).slice(0, 40)).filter(Boolean),
    });
    return NextResponse.json({ brief: { id: String(brief._id) } }, { status: 201 });
  } catch (e) { return serverError(e, "POST /api/briefs"); }
}
