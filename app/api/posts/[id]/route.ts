import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, SavedPost, User } from "@/lib/server/models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { ensureAdmin } from "@/lib/server/admin";

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in required.");
    if (!isValidId(params.id)) {
      return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    }
    await connectDb();
    const post = await Post.findById(params.id).select("authorId").lean();
    if (!post) return NextResponse.json({ error: "Post not found." }, { status: 404 });

    const isOwner = String(post.authorId) === me.id;
    if (!isOwner) {
      // Check the live DB role, not just the (possibly stale) JWT claim.
      const actor = await User.findById(me.id).select("role banned email").lean();
      if (!actor || !(await ensureAdmin(actor))) {
        return NextResponse.json(
          { error: "Only the author or an admin can delete this post." },
          { status: 403 },
        );
      }
    }

    await Post.deleteOne({ _id: params.id });
    await SavedPost.deleteMany({ postId: params.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "DELETE /api/posts/[id]");
  }
}
