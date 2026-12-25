import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { verificationGate } from "@/lib/server/student-verification";

// Poll vote + Not interested (hide) for a post.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in first.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    if (!isValidId(params.id)) return NextResponse.json({ error: "Invalid post." }, { status: 400 });
    const body = await readJson(request);
    await connectDb();
    if (body.action === "hide") {
      await User.updateOne({ _id: me.id }, { $addToSet: { hiddenPostIds: params.id } });
      return NextResponse.json({ ok: true, hidden: true });
    }
    if (body.action === "vote") {
      const post = await Post.findById(params.id);
      if (!post || post.kind !== "poll") return NextResponse.json({ error: "Poll not found." }, { status: 404 });
      const idx = Number(body.option_index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= (post.pollOptions || []).length)
        return NextResponse.json({ error: "Choose a poll option." }, { status: 400 });
      for (const opt of post.pollOptions) opt.votes = (opt.votes || []).filter((v: unknown) => String(v) !== me.id);
      post.pollOptions[idx].votes.push(me.id);
      await post.save();
      return NextResponse.json({ ok: true, poll_options: post.pollOptions.map((o: any, i: number) => ({ index: i, text: o.text, votes: (o.votes || []).map(String) })) });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) { return serverError(error, "POST /api/posts/[id]/interact"); }
}
