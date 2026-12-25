import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, SavedPost, User } from "@/lib/server/models";
import { getAuthUser, serverError } from "@/lib/server/http";
import { escapeRegex, serializePost } from "@/lib/server/serialize";
import { LIMITS } from "@/lib/limits";

export async function GET(request: Request) {
  try {
    const q = (new URL(request.url).searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ people: [], posts: [] });
    if (q.length > LIMITS.search) {
      return NextResponse.json({ error: `Search is too long (${LIMITS.search} characters max).` }, { status: 400 });
    }

    const me = await getAuthUser();
    await connectDb();
    const pattern = new RegExp(escapeRegex(q), "i");

    // Only email-verified, non-banned people are discoverable.
    const people = await User.find({
      emailVerified: { $ne: null },
      banned: { $ne: true },
      $or: [{ name: pattern }, { institute: pattern }, { skills: pattern }],
    })
      .select("name role avatarUrl verified institute skills")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const posts = await Post.find({ $or: [{ title: pattern }, { body: pattern }] })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("authorId", "name role avatarUrl verified")
      .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name")
      .lean();

    let saved = new Set<string>();
    if (me && posts.length > 0) {
      const rows = await SavedPost.find({
        userId: me.id,
        postId: { $in: posts.map((post: { _id: unknown }) => post._id) },
      }).select("postId").lean();
      saved = new Set(rows.map((row: { postId: unknown }) => String(row.postId)));
    }

    return NextResponse.json({
      people: people.map((user: Record<string, unknown>) => ({
        id: String(user._id),
        name: user.name,
        role: user.role,
        avatar_url: user.avatarUrl || null,
        verified: Boolean(user.verified),
        institute: user.institute || null,
        skills: user.skills || [],
      })),
      posts: posts.map((post: { _id: unknown }) =>
        serializePost(post, saved.has(String(post._id))),
      ),
    });
  } catch (error) {
    return serverError(error, "GET /api/search");
  }
}
