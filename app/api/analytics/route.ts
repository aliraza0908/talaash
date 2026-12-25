import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post } from "@/lib/server/models";
import { PostImpression, pktDay } from "@/lib/server/analytics-models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";

// POST { post_ids: [...] } — the feed reports posts that actually entered
// the viewport. Own posts never count. One row per viewer/post/day.
export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const ids = Array.isArray(body.post_ids)
      ? [...new Set(body.post_ids.filter((id: unknown) => isValidId(id)))].slice(0, 50)
      : [];
    if (!ids.length) return NextResponse.json({ ok: true, recorded: 0 });
    await connectDb();
    const posts = await Post.find({ _id: { $in: ids } }).select("authorId").lean();
    const day = pktDay();
    const ops = posts
      .filter((post: Record<string, unknown>) => String(post.authorId) !== me.id)
      .map((post: Record<string, unknown>) => ({
        updateOne: {
          filter: { viewerId: me.id, postId: post._id, day },
          update: { $setOnInsert: { viewerId: me.id, postId: post._id, authorId: post.authorId, day } },
          upsert: true,
        },
      }));
    if (ops.length) await PostImpression.bulkWrite(ops, { ordered: false });
    return NextResponse.json({ ok: true, recorded: ops.length });
  } catch (error) {
    return serverError(error, "POST /api/analytics");
  }
}
