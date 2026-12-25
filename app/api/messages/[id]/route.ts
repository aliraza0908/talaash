import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Conversation, Message } from "@/lib/server/models";
import { getAuthUser, serverError, unauthorized } from "@/lib/server/http";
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
      .populate("memberIds", "name role avatarUrl")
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

    return NextResponse.json({
      conversation: { id: String(conversation._id), other: serializeCommentAuthor(other) },
      messages,
    });
  } catch (error) {
    return serverError(error, "GET /api/messages/[id]");
  }
}
