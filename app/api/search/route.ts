import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, Post, SavedPost, User } from "@/lib/server/models";
import { SearchAppearance, pktDay } from "@/lib/server/analytics-models";
import { getAuthUser, serverError } from "@/lib/server/http";
import { escapeRegex, serializePost } from "@/lib/server/serialize";
import { LIMITS } from "@/lib/limits";
import { matchReason, matchedSkills } from "@/lib/server/match";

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
      role: { $in: ["Student", "Client"] },
      emailVerified: { $ne: null },
      banned: { $ne: true },
      studentVerificationStatus: { $nin: ["pending", "rejected"] },
      $or: [{ name: pattern }, { institute: pattern }, { skills: pattern }, { companyName: pattern }, { industry: pattern }, { city: pattern }],
    })
      .select("name role avatarUrl verified institute degree semester cgpa skills companyName companyType industry city username headline")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const posts = await Post.find({ $or: [{ title: pattern }, { body: pattern }, { skills: pattern }] })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("authorId", "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus")
      .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name avatarUrl")
      .lean();

    let saved = new Set<string>();
    if (me && posts.length > 0) {
      const rows = await SavedPost.find({
        userId: me.id,
        postId: { $in: posts.map((post: { _id: unknown }) => post._id) },
      }).select("postId").lean();
      saved = new Set(rows.map((row: { postId: unknown }) => String(row.postId)));
    }

    const connectionByOther = new Map<string, string>();
    if (me) {
      const connections = await Connection.find({
        $or: [{ requesterId: me.id }, { receiverId: me.id }],
      }).lean();
      for (const connection of connections) {
        const other =
          String(connection.requesterId) === me.id
            ? String(connection.receiverId)
            : String(connection.requesterId);
        connectionByOther.set(
          other,
          connection.status === "accepted"
            ? "accepted"
            : connection.status === "pending"
              ? String(connection.requesterId) === me.id
                ? "pending_sent"
                : "pending_received"
              : "none",
        );
      }
    }

    // Real search appearances for the private dashboard: one row per
    // searcher -> appeared member per day. Best-effort, never blocks search.
    if (me && people.length) {
      const day = pktDay();
      const ops = people
        .filter((user: Record<string, unknown>) => String(user._id) !== me.id)
        .map((user: Record<string, unknown>) => ({
          updateOne: {
            filter: { searcherId: me.id, viewedId: user._id, day },
            update: { $setOnInsert: { searcherId: me.id, viewedId: user._id, day } },
            upsert: true,
          },
        }));
      if (ops.length) await SearchAppearance.bulkWrite(ops, { ordered: false }).catch(() => undefined);
    }

    return NextResponse.json({
      people: people.map((user: Record<string, unknown>) => ({
        id: String(user._id),
        name: user.name,
        role: user.role,
        avatar_url: user.avatarUrl || null,
        verified: Boolean(user.verified),
        institute: user.institute || null,
        degree: user.degree || null,
        semester: user.semester || null,
        cgpa: typeof user.cgpa === "number" ? user.cgpa : null,
        company_name: user.companyName || null,
        company_type: user.companyType || null,
        industry: user.industry || null,
        city: user.city || null,
        skills: user.skills || [],
        username: user.username || null,
        headline: user.headline || null,
        connection_status: connectionByOther.get(String(user._id)) || "none",
      })),
      posts: await (async () => {
        const viewer = me ? await User.findById(me.id).select("skills").lean() : null;
        const viewerSkills: string[] = Array.isArray((viewer as { skills?: unknown } | null)?.skills)
          ? (viewer as { skills: string[] }).skills
          : [];
        return posts.map((post: Record<string, any>) => {
          const matched = matchedSkills(post, viewerSkills);
          return serializePost(post, saved.has(String(post._id)), {
            matched_skills: matched,
            match_reason: matchReason(matched),
          });
        });
      })(),
    });
  } catch (error) {
    return serverError(error, "GET /api/search");
  }
}
