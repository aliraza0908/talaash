import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeCommentAuthor, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { LIMITS, textError } from "@/lib/limits";
import { verificationGate } from "@/lib/server/student-verification";
import { rateLimit } from "@/lib/server/rate-limit";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to comment.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const limited = rateLimit(`comment:${me.id}`, 30, 60 * 60 * 1000);
    if (limited) return limited;
    if (!isValidId(params.id)) {
      return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    }
    const body = await readJson(request);
    const text = String(body.body || "").trim();
    if (!text) return NextResponse.json({ error: "Write a comment first." }, { status: 400 });
    const invalid = textError("Comment", text, LIMITS.comment);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    await connectDb();
    const post = await Post.findById(params.id);
    if (!post) return NextResponse.json({ error: "Post not found." }, { status: 404 });

    const recentDuplicate = post.comments.some(
      (c: { authorId: unknown; body?: string; createdAt?: Date }) =>
        String(c.authorId) === me.id && c.body === text &&
        c.createdAt && Date.now() - new Date(c.createdAt).getTime() < 10000,
    );
    if (recentDuplicate) {
      return NextResponse.json({ error: "That comment was just posted." }, { status: 409 });
    }
    post.comments.push({ authorId: me.id, body: text, createdAt: new Date() });
    await post.save();
    const saved = post.comments[post.comments.length - 1];

    const actor = await User.findById(me.id).select("name role avatarUrl").lean();
    if (String(post.authorId) !== me.id) {
      await notify(
        String(post.authorId),
        "comment",
        `${actor?.name || "Someone"} commented on your post.`,
        "/feed",
        me.id,
      );
    }

    return NextResponse.json(
      {
        comment: {
          id: String(saved._id),
          author: serializeCommentAuthor(actor),
          body: saved.body,
          created_at: toIso(saved.createdAt),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return serverError(error, "POST /api/posts/[id]/comments");
  }
}
