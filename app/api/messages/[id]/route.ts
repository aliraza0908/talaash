import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Conversation, Message } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeCommentAuthor, serializeMessage } from "@/lib/server/serialize";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    if (!isValidId(params.id)) {
      return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
    }
    await connectDb();
    const conversation = await Conversation.findById(params.id)
      .populate("memberIds", "name role avatarUrl lastActiveAt headline username")
      .lean();
    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    const members: Record<string, any>[] = Array.isArray(conversation.memberIds)
      ? conversation.memberIds
      : [];
    if (!members.some((member) => String(member?._id) === me.id)) {
      return NextResponse.json(
        { error: "You are not part of this conversation." },
        { status: 403 },
      );
    }
    const other = members.find((member) => String(member?._id) !== me.id);

    // Mark the other person's messages as read now that the thread is open.
    await Message.updateMany(
      { conversationId: params.id, senderId: { $ne: me.id }, readAt: null },
      { readAt: new Date() },
    );

    const recent = await Message.find({ conversationId: params.id })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const messages = recent.reverse().map((message: Record<string, unknown>) =>
      serializeMessage(message),
    );

    const { User } = await import("@/lib/server/models");
    await User.updateOne({ _id: me.id }, { lastActiveAt: new Date() });
    return NextResponse.json({
      conversation: { id: String(conversation._id), muted: ((conversation as any).mutedBy || []).map(String).includes(me.id), other: { ...serializeCommentAuthor(other), last_active_at: (other as any)?.lastActiveAt ? new Date((other as any).lastActiveAt).toISOString() : null, headline: (other as any)?.headline || null } },
      messages,
    });
  } catch (error) {
    return serverError(error, "GET /api/messages/[id]");
  }
}

// Conversation details actions: mute/unmute, delete (hide for me only).
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    if (!isValidId(params.id)) return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
    const body = await readJson(request);
    await connectDb();
    const conversation = await Conversation.findById(params.id);
    if (!conversation || !(conversation.memberIds || []).map(String).includes(me.id))
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    if (body.action === "mute" || body.action === "unmute") {
      const set = new Set((conversation.mutedBy || []).map(String));
      if (body.action === "mute") set.add(me.id); else set.delete(me.id);
      conversation.mutedBy = [...set];
      await conversation.save();
      return NextResponse.json({ ok: true, muted: body.action === "mute" });
    }
    if (body.action === "delete") {
      conversation.hiddenFor = [...(conversation.hiddenFor || []).filter((h: any) => String(h.userId) !== me.id), { userId: me.id, at: new Date() }];
      await conversation.save();
      return NextResponse.json({ ok: true, deleted: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) { return serverError(error, "PATCH /api/messages/[id]"); }
}
