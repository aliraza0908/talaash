import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Post, Report, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { rateLimit } from "@/lib/server/rate-limit";

// Report + block. Blocking is one-way and silent: the blocked person is
// not told, they simply cannot message or connect with the blocker.
export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const limited = rateLimit(`safety:${me.id}`, 30, 60 * 60 * 1000);
    if (limited) return limited;
    const body = await readJson(request);
    const action = String(body.action || "");
    await connectDb();

    if (action === "report") {
      const targetType = body.target_type === "post" ? "post" : body.target_type === "user" ? "user" : null;
      const targetId = body.target_id;
      const reason = String(body.reason || "").trim().slice(0, 500);
      if (!targetType || !isValidId(targetId)) return NextResponse.json({ error: "Invalid report." }, { status: 400 });
      if (reason.length < 5) return NextResponse.json({ error: "Write why you are reporting this." }, { status: 400 });
      if (targetType === "user" && targetId === me.id) return NextResponse.json({ error: "You cannot report yourself." }, { status: 400 });
      const exists = targetType === "user" ? await User.exists({ _id: targetId }) : await Post.exists({ _id: targetId });
      if (!exists) return NextResponse.json({ error: "That content could not be found." }, { status: 404 });
      const open = await Report.findOne({ reporterId: me.id, targetType, targetId, status: "open" }).lean();
      if (!open) await Report.create({ reporterId: me.id, targetType, targetId, reason });
      return NextResponse.json({ ok: true, message: "Report sent. Talaash will review it." });
    }

    if (action === "block" || action === "unblock") {
      const userId = body.user_id;
      if (!isValidId(userId) || userId === me.id) return NextResponse.json({ error: "Invalid user." }, { status: 400 });
      const target = await User.exists({ _id: userId });
      if (!target) return NextResponse.json({ error: "That person could not be found." }, { status: 404 });
      if (action === "block") await User.updateOne({ _id: me.id }, { $addToSet: { blockedUsers: userId } });
      else await User.updateOne({ _id: me.id }, { $pull: { blockedUsers: userId } });
      return NextResponse.json({ ok: true, blocked: action === "block" });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) { return serverError(error, "POST /api/safety"); }
}

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const user = await User.findById(me.id).select("blockedUsers").lean();
    return NextResponse.json({ blocked: (user?.blockedUsers || []).map((id: unknown) => String(id)) });
  } catch (error) { return serverError(error, "GET /api/safety"); }
}
