import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeCommentAuthor, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to comment.");
    if (!isValidId(params.id)) {
      return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    }
    const body = await readJson(request);
    const text = String(body.body || "").trim();
    if (!text) return NextResponse.json({ error: "Write a comment first." }, { status: 400 });
    if (text.length > 2000) {
      return NextResponse.json({ error: "Comment is too long (2000 characters max)." }, { status: 400 });
    }

    await connectDb();
    const post = await Post.findById(params.id);
    if (!post) return NextResponse.json({ error: "Post not found." }, { status: 404 });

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
