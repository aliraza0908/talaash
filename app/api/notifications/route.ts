import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Notification } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, toIso } from "@/lib/server/serialize";

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const [notifications, unread] = await Promise.all([
      Notification.find({ userId: me.id }).sort({ createdAt: -1 }).limit(50).populate("actorId", "name avatarUrl role").lean(),
      Notification.countDocuments({ userId: me.id, read: false }),
    ]);
    return NextResponse.json({
      notifications: notifications.map((notification: Record<string, any>) => ({
        id: String(notification._id),
        type: notification.type || "info",
        text: notification.text || "",
        link: notification.link || null,
        read: Boolean(notification.read),
        created_at: toIso(notification.createdAt),
        actor: notification.actorId && typeof notification.actorId === "object"
          ? {
              id: String(notification.actorId._id),
              name: notification.actorId.name || "Member",
              avatar_url: notification.actorId.avatarUrl || null,
              role: notification.actorId.role || null,
            }
          : null,
      })),
      unread,
    });
  } catch (error) {
    return serverError(error, "GET /api/notifications");
  }
}

export async function PATCH(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const body = await readJson(request);
    await connectDb();

    if (body.all === true) {
      await Notification.updateMany({ userId: me.id, read: false }, { read: true });
    } else if (body.id) {
      if (!isValidId(body.id)) {
        return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
      }
      await Notification.updateOne({ _id: body.id, userId: me.id }, { read: true });
    } else {
      return NextResponse.json(
        { error: "Pass a notification id or all: true." },
        { status: 400 },
      );
    }

    const unread = await Notification.countDocuments({ userId: me.id, read: false });
    return NextResponse.json({ ok: true, unread });
  } catch (error) {
    return serverError(error, "PATCH /api/notifications");
  }
}

export async function DELETE(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!isValidId(id)) return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
    await connectDb();
    await Notification.deleteOne({ _id: id, userId: me.id });
    const unread = await Notification.countDocuments({ userId: me.id, read: false });
    return NextResponse.json({ ok: true, unread });
  } catch (error) { return serverError(error, "DELETE /api/notifications"); }
}
