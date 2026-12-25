import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Conversation, Message, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeCommentAuthor, serializeMessage, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { LIMITS, textError } from "@/lib/limits";

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();

    const conversations = await Conversation.find({ memberIds: me.id })
      .populate("memberIds", "name role avatarUrl")
      .lean();

    const rows = await Promise.all(
      conversations.map(async (conversation: Record<string, any>) => {
        const members: Record<string, any>[] = Array.isArray(conversation.memberIds)
          ? conversation.memberIds
          : [];
        const other = members.find((member) => String(member?._id) !== me.id);
        const [last, unread] = await Promise.all([
          Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1 }).lean(),
          Message.countDocuments({
            conversationId: conversation._id,
            senderId: { $ne: me.id },
            readAt: null,
          }),
        ]);
        return {
          id: String(conversation._id),
          other: serializeCommentAuthor(other),
          last_message: last
            ? {
                body: last.body,
                created_at: toIso(last.createdAt),
                sender_id: String(last.senderId),
              }
            : null,
          unread,
          updated_at: toIso(conversation.lastMessageAt || conversation.updatedAt),
        };
      }),
    );

    rows.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    return NextResponse.json({ conversations: rows });
  } catch (error) {
    return serverError(error, "GET /api/messages");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    const text = String(body.body || "").trim();
    if (!text) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
    const invalid = textError("Message", text, LIMITS.message);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    await connectDb();
    let conversation;
    let receiverId: string;

    if (body.conversation_id) {
      if (!isValidId(body.conversation_id)) {
        return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
      }
      conversation = await Conversation.findById(body.conversation_id);
      if (!conversation) {
        return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
      }
      const memberIds = (conversation.memberIds || []).map((id: unknown) => String(id));
      if (!memberIds.includes(me.id)) {
        return NextResponse.json(
          { error: "You are not part of this conversation." },
          { status: 403 },
        );
      }
      receiverId = memberIds.find((id: string) => id !== me.id) || "";
    } else {
      if (!isValidId(body.receiver_id) || body.receiver_id === me.id) {
        return NextResponse.json(
          { error: "Choose another person to message." },
          { status: 400 },
        );
      }
      receiverId = body.receiver_id;
      const receiver = await User.findById(receiverId).select("banned").lean();
      if (!receiver || receiver.banned) {
        return NextResponse.json({ error: "That person could not be found." }, { status: 404 });
      }
      conversation = await Conversation.findOne({
        memberIds: { $all: [me.id, receiverId], $size: 2 },
      });
      if (!conversation) {
        conversation = await Conversation.create({ memberIds: [me.id, receiverId] });
      }
    }

    const duplicate = await Message.findOne({
      conversationId: conversation._id, senderId: me.id, body: text,
      createdAt: { $gte: new Date(Date.now() - 10000) },
    }).sort({ createdAt: -1 }).lean();
    if (duplicate) {
      return NextResponse.json(
        { message: serializeMessage(duplicate), conversation_id: String(conversation._id), duplicate: true },
        { status: 200 },
      );
    }
    const message = await Message.create({
      conversationId: conversation._id,
      senderId: me.id,
      body: text,
    });
    conversation.lastMessageAt = new Date();
    await conversation.save();

    if (receiverId) {
      const actor = await User.findById(me.id).select("name").lean();
      await notify(
        receiverId,
        "message",
        `${actor?.name || "Someone"} sent you a message.`,
        "/messages",
        me.id,
      );
    }

    return NextResponse.json(
      {
        message: serializeMessage(message.toObject()),
        conversation_id: String(conversation._id),
      },
      { status: 201 },
    );
  } catch (error) {
    return serverError(error, "POST /api/messages");
  }
}
