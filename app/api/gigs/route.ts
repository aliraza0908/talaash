/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { escapeRegex } from "@/lib/server/serialize";
import { serializeGig, sellerStats } from "@/lib/server/marketplace";
import { GIG_CATEGORIES } from "@/lib/marketplace";
import { verificationGate, companyGateResponse } from "@/lib/server/student-verification";
import { LIMITS } from "@/lib/limits";

const AUTHOR = "name role avatarUrl companyName verified city institute headline bio createdAt studentVerificationMethod studentVerificationStatus";

export async function GET(request: Request) {
  try {
    const me = await getAuthUser();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").slice(0, 100);
    const category = url.searchParams.get("category") || "";
    const sort = url.searchParams.get("sort") || "newest";
    const maxPrice = Number(url.searchParams.get("max_price")) || 0;
    const mine = url.searchParams.get("mine") === "1";
    await connectDb();
    const filter: any = { postType: "gig", gigStatus: { $ne: "draft" } };
    if (!mine) filter.gigStatus = "active";
    if (mine) { if (!me) return unauthorized(); filter.authorId = me.id; delete filter.gigStatus; }
    if (category && (GIG_CATEGORIES as readonly string[]).includes(category)) filter.category = category;
    if (q) { const rx = new RegExp(escapeRegex(q), "i"); filter.$or = [{ title: rx }, { body: rx }, { skills: rx }, { searchTags: rx }]; }
    const rows = await Post.find(filter).sort({ createdAt: -1 }).limit(60).populate("authorId", AUTHOR).lean();
    const stats = await sellerStats([...new Set(rows.map((r: any) => String(r.authorId?._id || r.authorId)))]);
    let gigs = await Promise.all(rows.map((r: any) => serializeGig(r, me?.id || null, stats)));
    if (maxPrice > 0) gigs = gigs.filter((g) => g.from_price_pkr <= maxPrice);
    if (sort === "price_low") gigs.sort((a, b) => a.from_price_pkr - b.from_price_pkr);
    if (sort === "price_high") gigs.sort((a, b) => b.from_price_pkr - a.from_price_pkr);
    if (sort === "rating") gigs.sort((a, b) => (b.rating.average || 0) - (a.rating.average || 0) || b.rating.count - a.rating.count);
    if (sort === "orders") gigs.sort((a, b) => b.completed_orders - a.completed_orders);
    return NextResponse.json({ gigs, categories: GIG_CATEGORIES });
  } catch (e) { return serverError(e, "GET /api/gigs"); }
}

function cleanPackages(raw: any) {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const names = ["Basic", "Standard", "Premium"];
  const out = raw.map((p: any, i: number) => ({
    name: names[i], title: String(p.title || names[i]).slice(0, 80),
    description: String(p.description || "").slice(0, 500),
    pricePkr: Math.round(Number(p.price_pkr)), deliveryDays: Math.round(Number(p.delivery_days)),
    revisions: Math.round(Number(p.revisions)), features: (Array.isArray(p.features) ? p.features : []).slice(0, 10).map((f: any) => String(f).slice(0, 120)).filter(Boolean),
  }));
  if (out.some((p) => !(p.pricePkr >= 100 && p.pricePkr <= LIMITS.priceMax) || !(p.deliveryDays >= 1 && p.deliveryDays <= 90) || !(p.revisions >= 0 && p.revisions <= 20))) return null;
  return out;
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized("Sign in to create a gig.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const title = String(body.title || "").trim().slice(0, LIMITS.postTitle);
    const description = String(body.description || "").trim().slice(0, LIMITS.postBody);
    const category = String(body.category || "");
    const packages = cleanPackages(body.packages);
    if (title.length < 10) return NextResponse.json({ error: "Give your gig a clear title (at least 10 characters)." }, { status: 400 });
    if (description.length < 40) return NextResponse.json({ error: "Describe your service in at least 40 characters." }, { status: 400 });
    if (!(GIG_CATEGORIES as readonly string[]).includes(category)) return NextResponse.json({ error: "Choose a category." }, { status: 400 });
    if (!packages) return NextResponse.json({ error: "Set all three packages: price PKR 100+, delivery 1-90 days, revisions 0-20." }, { status: 400 });
    await connectDb();
    const meRow: any = await User.findById(me.id).select("role companyStatus banned").lean();
    if (!meRow || meRow.banned) return NextResponse.json({ error: "Account not available." }, { status: 403 });
    const cg = companyGateResponse(meRow); if (cg) return cg;
    const media = (Array.isArray(body.media) ? body.media : []).slice(0, 6)
      .map((m: any) => ({ url: String(m.url || "").slice(0, 500), type: m.type === "video" ? "video" : "image", name: String(m.name || "").slice(0, 160) }))
      .filter((m: any) => /^https:\/\//.test(m.url));
    const created = await Post.create({
      authorId: me.id, postType: "gig", title, body: description, category,
      subcategory: String(body.subcategory || "").slice(0, 60) || undefined,
      price: Math.min(...packages.map((p) => p.pricePkr)), packages, media,
      skills: (Array.isArray(body.skills) ? body.skills : []).slice(0, 10).map((s: any) => String(s).slice(0, 40)).filter(Boolean),
      searchTags: (Array.isArray(body.search_tags) ? body.search_tags : []).slice(0, 8).map((s: any) => String(s).slice(0, 40)).filter(Boolean),
      extras: (Array.isArray(body.extras) ? body.extras : []).slice(0, 6).map((e: any) => ({ title: String(e.title || "").slice(0, 100), pricePkr: Math.round(Number(e.price_pkr)), extraDays: Math.round(Number(e.extra_days) || 0) })).filter((e: any) => e.title && e.pricePkr >= 100),
      faqs: (Array.isArray(body.faqs) ? body.faqs : []).slice(0, 8).map((f: any) => ({ question: String(f.question || "").slice(0, 200), answer: String(f.answer || "").slice(0, 1000) })).filter((f: any) => f.question && f.answer),
      requirements: (Array.isArray(body.requirements) ? body.requirements : []).slice(0, 8).map((r: any) => String(r).slice(0, 200)).filter(Boolean),
      gigStatus: body.publish === false ? "draft" : "active",
    });
    const row = await Post.findById(created._id).populate("authorId", AUTHOR).lean();
    return NextResponse.json({ gig: await serializeGig(row, me.id) }, { status: 201 });
  } catch (e) { return serverError(e, "POST /api/gigs"); }
}
