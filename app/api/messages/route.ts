import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Conversation, Message, Notification, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializeCommentAuthor, serializeMessage, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { LIMITS, textError } from "@/lib/limits";
import { verificationGate } from "@/lib/server/student-verification";
import { sendTemplated } from "@/lib/server/email";
import { messageEmail } from "@/lib/server/email-templates";

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();

    const conversations = await Conversation.find({ memberIds: me.id })
      .populate("memberIds", "name role avatarUrl lastActiveAt headline username")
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
        const hiddenRow = (conversation.hiddenFor || []).find((h: any) => String(h.userId) === me.id);
        if (hiddenRow && (!conversation.lastMessageAt || new Date(conversation.lastMessageAt) <= new Date(hiddenRow.at))) return null;
        return {
          id: String(conversation._id),
          other: { ...serializeCommentAuthor(other), last_active_at: other?.lastActiveAt ? new Date(other.lastActiveAt).toISOString() : null, headline: other?.headline || null },
          muted: (conversation.mutedBy || []).map(String).includes(me.id),
          last_message: last
            ? {
                body: last.body || (last.attachmentName ? `Attachment: ${last.attachmentName}` : "Attachment"),
                created_at: toIso(last.createdAt),
                sender_id: String(last.senderId),
              }
            : null,
          unread,
          updated_at: toIso(conversation.lastMessageAt || conversation.updatedAt),
        };
      }),
    );

    const visible = rows.filter((r): r is NonNullable<typeof r> => Boolean(r));
    visible.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
    return NextResponse.json({ conversations: visible });
  } catch (error) {
    return serverError(error, "GET /api/messages");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    const { rateLimit } = await import("@/lib/server/rate-limit");
    const limited = rateLimit(`msg:${me.id}`, 60, 60 * 60 * 1000);
    if (limited) return limited;
    const body = await readJson(request);
    const text = String(body.body || "").trim();
    const rawAttachment =
      body.attachment && typeof body.attachment === "object" ? body.attachment : null;
    let attachment: { url: string; name: string; type: "image" | "pdf"; size: number } | null = null;
    if (rawAttachment) {
      const url = String(rawAttachment.url || "");
      const name = String(rawAttachment.name || "").trim().slice(0, 160);
      const type = rawAttachment.type === "pdf" ? "pdf" : rawAttachment.type === "image" ? "image" : null;
      const size = Number(rawAttachment.size || 0);
      let hostOk = false;
      try {
        const parsed = new URL(url);
        hostOk = parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
      } catch {
        hostOk = false;
      }
      if (!hostOk || !type || !name) {
        return NextResponse.json({ error: "That attachment could not be verified. Please attach it again." }, { status: 400 });
      }
      const maxBytes = type === "pdf" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      if (!Number.isFinite(size) || size <= 0 || size > maxBytes) {
        return NextResponse.json(
          { error: type === "pdf" ? "PDF files must be 10 MB or smaller." : "Photos must be 5 MB or smaller." },
          { status: 400 },
        );
      }
      attachment = { url, name, type, size };
    }
    if (!text && !attachment) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
    const invalid = text ? textError("Message", text, LIMITS.message) : null;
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

    // Block check both ways, silent refusal.
    const [meRow, receiverRow] = await Promise.all([
      User.findById(me.id).select("blockedUsers").lean(),
      User.findById(receiverId).select("blockedUsers banned").lean(),
    ]);
    const blockedEither =
      (meRow?.blockedUsers || []).map(String).includes(receiverId) ||
      (receiverRow?.blockedUsers || []).map(String).includes(me.id);
    if (blockedEither || receiverRow?.banned) {
      return NextResponse.json({ error: "That person could not be found." }, { status: 404 });
    }
    const duplicate = await Message.findOne({
      conversationId: conversation._id, senderId: me.id, body: text,
      attachmentUrl: attachment?.url || null,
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
      attachmentUrl: attachment?.url || null,
      attachmentName: attachment?.name || null,
      attachmentType: attachment?.type || null,
      attachmentSize: attachment?.size || null,
    });
    conversation.lastMessageAt = new Date();
    conversation.hiddenFor = [];
    await conversation.save();
    await User.updateOne({ _id: me.id }, { lastActiveAt: new Date() });

    if (receiverId && !(conversation.mutedBy || []).map(String).includes(receiverId)) {
      const actor = await User.findById(me.id).select("name").lean();
      // Email at most once an hour per sender, so a fast chat does not
      // flood the inbox (or burn the Resend free-tier daily limit).
      const recentNote = await Notification.findOne({
        userId: receiverId, actorId: me.id, type: "message",
        createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
      }).select("_id").lean();
      await notify(
        receiverId,
        "message",
        `${actor?.name || "Someone"} sent you a message.`,
        "/messages",
        me.id,
      );
      if (!recentNote) {
        const receiver = await User.findById(receiverId).select("name email emailVerified banned").lean() as any;
        if (receiver?.email && receiver.emailVerified && !receiver.banned) {
          await sendTemplated(receiver.email, messageEmail(receiver.name, actor?.name || "Someone")).catch(() => undefined);
        }
      }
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
