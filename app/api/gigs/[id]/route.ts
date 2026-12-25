/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post } from "@/lib/server/models";
import { Review } from "@/lib/server/marketplace-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeAuthor, toIso } from "@/lib/server/serialize";
import { serializeGig } from "@/lib/server/marketplace";

const AUTHOR = "name role avatarUrl companyName verified city institute headline bio createdAt studentVerificationMethod studentVerificationStatus";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    if (!isValidId(params.id)) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    const me = await getAuthUser();
    await connectDb();
    const post: any = await Post.findOne({ _id: params.id, postType: "gig" }).populate("authorId", AUTHOR).lean();
    if (!post) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    const url = new URL(request.url);
    const rq = (url.searchParams.get("review_q") || "").toLowerCase();
    const rsort = url.searchParams.get("review_sort") || "recent";
    let reviews = await Review.find({ gigId: params.id }).sort({ createdAt: -1 }).limit(100)
      .populate("buyerId", "name avatarUrl role").lean();
    if (rq) reviews = reviews.filter((r: any) => (r.text || "").toLowerCase().includes(rq));
    if (rsort === "helpful") reviews.sort((a: any, b: any) => (b.helpfulBy?.length || 0) - (a.helpfulBy?.length || 0));
    if (rsort === "highest") reviews.sort((a: any, b: any) => b.rating - a.rating);
    if (rsort === "lowest") reviews.sort((a: any, b: any) => a.rating - b.rating);
    return NextResponse.json({
      gig: await serializeGig(post, me?.id || null),
      reviews: reviews.map((r: any) => ({
        id: String(r._id), buyer: serializeAuthor(r.buyerId), rating: r.rating,
        communication: r.communication || null, quality: r.quality || null, value: r.value || null,
        text: r.text || "", helpful_count: (r.helpfulBy || []).length,
        helpful_by_me: me ? (r.helpfulBy || []).some((x: any) => String(x) === me.id) : false,
        created_at: toIso(r.createdAt),
      })),
    });
  } catch (e) { return serverError(e, "GET /api/gigs/[id]"); }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser(); if (!me) return unauthorized();
    if (!isValidId(params.id)) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    const body = await readJson(request);
    await connectDb();
    const post: any = await Post.findOne({ _id: params.id, postType: "gig" });
    if (!post) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    if (String(post.authorId) !== me.id) return NextResponse.json({ error: "Only the seller can change this gig." }, { status: 403 });
    if (["active", "paused", "draft"].includes(body.status)) post.gigStatus = body.status;
    if (typeof body.title === "string" && body.title.trim().length >= 10) post.title = body.title.trim().slice(0, 120);
    if (typeof body.description === "string" && body.description.trim().length >= 40) post.body = body.description.trim().slice(0, 3000);
    await post.save();
    const row = await Post.findById(post._id).populate("authorId", AUTHOR).lean();
    return NextResponse.json({ gig: await serializeGig(row, me.id) });
  } catch (e) { return serverError(e, "PATCH /api/gigs/[id]"); }
}
