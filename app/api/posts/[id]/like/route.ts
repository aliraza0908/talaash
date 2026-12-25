import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { verificationGate } from "@/lib/server/student-verification";
import { rateLimit } from "@/lib/server/rate-limit";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to like posts.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const limited = rateLimit(`like:${me.id}`, 120, 60 * 60 * 1000);
    if (limited) return limited;
    if (!isValidId(params.id)) {
      return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    }
    await connectDb();
    const post = await Post.findById(params.id);
    if (!post) return NextResponse.json({ error: "Post not found." }, { status: 404 });

    const body = await readJson(request).catch(() => ({} as Record<string, any>));
    const reactionType = ["like","celebrate","support","love","insightful"].includes(body.reaction) ? body.reaction : "like";
    const likes: string[] = (post.likes || []).map((id: unknown) => String(id));
    const mine = (post.reactions || []).find((r: any) => String(r.userId) === me.id);
    // Same reaction again (or plain Like while reacted) removes it; a
    // different reaction switches. Legacy likes without a reaction row
    // count as "like".
    const current = mine?.type || (likes.includes(me.id) ? "like" : null);
    const liked = current !== reactionType;
    post.reactions = (post.reactions || []).filter((r: any) => String(r.userId) !== me.id);
    if (liked) post.reactions.push({ userId: me.id, type: reactionType });
    post.likes = liked ? [...new Set([...likes, me.id])] : likes.filter((id) => id !== me.id);
    await post.save();

    if (liked && String(post.authorId) !== me.id) {
      const actor = await User.findById(me.id).select("name").lean();
      await notify(
        String(post.authorId),
        "like",
        `${actor?.name || "Someone"} liked your post.`,
        "/feed",
        me.id,
      );
    }

    return NextResponse.json({
      likes: (post.likes || []).map((id: unknown) => String(id)),
      liked,
      reaction: liked ? reactionType : null,
      reactions: (post.reactions || []).map((r: any) => ({ user_id: String(r.userId), type: r.type })),
    });
  } catch (error) {
    return serverError(error, "POST /api/posts/[id]/like");
  }
}
