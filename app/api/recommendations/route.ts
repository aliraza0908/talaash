import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { verificationGate } from "@/lib/server/student-verification";

// Ask a connection for a recommendation, or write one for a connection.
export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const targetId = String(body.user_id || "");
    if (!isValidId(targetId) || targetId === me.id) return NextResponse.json({ error: "Choose another member." }, { status: 400 });
    await connectDb();
    const target = await User.findById(targetId).select("name banned").lean();
    if (!target || target.banned) return NextResponse.json({ error: "That member could not be found." }, { status: 404 });
    const connected = await Connection.exists({ status: "accepted", $or: [{ requesterId: me.id, receiverId: targetId }, { requesterId: targetId, receiverId: me.id }] });
    if (!connected) return NextResponse.json({ error: "Recommendations are between connections. Connect first." }, { status: 403 });
    const actor = await User.findById(me.id).select("name avatarUrl").lean();
    if (body.action === "ask") {
      const message = String(body.message || "").trim().slice(0, 500);
      await notify(targetId, "recommendation_request", `${actor?.name || "A connection"} asked you for a recommendation${message ? `: "${message}"` : "."}`, `/u/${me.id}`, me.id);
      return NextResponse.json({ ok: true, message: "Request sent." });
    }
    if (body.action === "write") {
      const text = String(body.text || "").trim();
      if (text.length < 20 || text.length > 1000) return NextResponse.json({ error: "Write 20-1000 characters." }, { status: 400 });
      const existing = await User.findOne({ _id: targetId, "recommendations.fromId": me.id }).select("_id").lean();
      if (existing) return NextResponse.json({ error: "You already recommended this member." }, { status: 409 });
      await User.updateOne({ _id: targetId }, { $push: { recommendations: { fromId: me.id, fromName: actor?.name || "Member", fromAvatarUrl: actor?.avatarUrl || undefined, text, createdAt: new Date() } } });
      await notify(targetId, "recommendation", `${actor?.name || "A connection"} wrote you a recommendation.`, `/u/${targetId}`, me.id);
      return NextResponse.json({ ok: true, message: "Recommendation published on their profile." });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) { return serverError(error, "POST /api/recommendations"); }
}
