import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Application, Post, SavedPost, User } from "@/lib/server/models";
import { matchReason, matchedSkills } from "@/lib/server/match";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializePost } from "@/lib/server/serialize";

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const rows = await SavedPost.find({ userId: me.id })
      .sort({ createdAt: -1 })
      .populate({
        path: "postId",
        populate: [
          { path: "authorId", select: "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus" },
          { path: "comments.authorId", select: "name role avatarUrl" },
        ],
      })
      .lean();
    const live = rows.filter((row: Record<string, any>) => row.postId);
    const [viewer, myApplications] = await Promise.all([
      User.findById(me.id).select("skills").lean(),
      live.length
        ? Application.find({ applicantId: me.id, postId: { $in: live.map((row: Record<string, any>) => row.postId._id) } }).select("postId").lean()
        : [],
    ]);
    const viewerSkills: string[] = Array.isArray((viewer as { skills?: unknown } | null)?.skills)
      ? (viewer as { skills: string[] }).skills
      : [];
    const appliedIds = new Set((myApplications as { postId: unknown }[]).map((row) => String(row.postId)));
    return NextResponse.json({
      saved: live.map((row: Record<string, any>) => {
        const matched = matchedSkills(row.postId, viewerSkills);
        return {
          id: String(row._id),
          post: serializePost(row.postId, true, {
            matched_skills: matched,
            match_reason: matchReason(matched),
            applied: appliedIds.has(String(row.postId._id)),
          }),
        };
      }),
    });
  } catch (error) {
    return serverError(error, "GET /api/saved");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    if (!isValidId(body.post_id)) {
      return NextResponse.json({ error: "post_id is required." }, { status: 400 });
    }
    await connectDb();
    const post = await Post.findById(body.post_id).select("_id").lean();
    if (!post) return NextResponse.json({ error: "Post not found." }, { status: 404 });
    await SavedPost.updateOne(
      { userId: me.id, postId: body.post_id },
      {},
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "POST /api/saved");
  }
}

export async function DELETE(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const postId = new URL(request.url).searchParams.get("post_id");
    if (!isValidId(postId)) {
      return NextResponse.json({ error: "post_id is required." }, { status: 400 });
    }
    await connectDb();
    await SavedPost.deleteOne({ userId: me.id, postId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "DELETE /api/saved");
  }
}
