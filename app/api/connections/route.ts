import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { Connection, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { verificationGate } from "@/lib/server/student-verification";

async function populatedConnection(id: unknown) {
  return Connection.findById(id)
    .populate("requesterId", "name role avatarUrl verified institute studentVerificationMethod studentVerificationStatus")
    .populate("receiverId", "name role avatarUrl verified institute studentVerificationMethod studentVerificationStatus")
    .lean();
}

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    await connectDb();
    const connections = await Connection.find({
      $or: [{ requesterId: me.id }, { receiverId: me.id }],
    })
      .sort({ createdAt: -1 })
      .populate("requesterId", "name role avatarUrl verified institute studentVerificationMethod studentVerificationStatus")
      .populate("receiverId", "name role avatarUrl verified institute studentVerificationMethod studentVerificationStatus")
      .lean();
    return NextResponse.json({ connections });
  } catch (error) {
    return serverError(error, "GET /api/connections");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const receiverId = body.receiver_id;
    if (!isValidId(receiverId) || receiverId === me.id) {
      return NextResponse.json(
        { error: "Choose another person to connect with." },
        { status: 400 },
      );
    }
    await connectDb();
    const receiver = await User.findById(receiverId).select("banned blockedUsers").lean();
    const meRow = await User.findById(me.id).select("blockedUsers").lean();
    if ((receiver?.blockedUsers || []).map(String).includes(me.id) ||
        (meRow?.blockedUsers || []).map(String).includes(String(receiverId))) {
      return NextResponse.json({ error: "That person could not be found." }, { status: 404 });
    }
    if (!receiver || receiver.banned) {
      return NextResponse.json({ error: "That person could not be found." }, { status: 404 });
    }

    const existing = await Connection.findOne({
      $or: [
        { requesterId: me.id, receiverId },
        { requesterId: receiverId, receiverId: me.id },
      ],
    });
    if (existing && existing.status !== "declined") {
      return NextResponse.json(
        {
          error:
            existing.status === "accepted"
              ? "You are already connected."
              : "A connection request already exists.",
        },
        { status: 409 },
      );
    }

    let connection;
    if (existing) {
      // Revive a declined request as a fresh pending one from me.
      existing.requesterId = me.id;
      existing.receiverId = receiverId;
      existing.status = "pending";
      await existing.save();
      connection = existing;
    } else {
      connection = await Connection.create({ requesterId: me.id, receiverId });
    }

    const actor = await User.findById(me.id).select("name").lean();
    await notify(
      receiverId,
      "connection_request",
      `${actor?.name || "Someone"} sent you a connection request.`,
      "/network",
        me.id,
    );
    return NextResponse.json(
      { connection: await populatedConnection(connection._id) },
      { status: 201 },
    );
  } catch (error) {
    // Unique-index race: a parallel request created the pair first.
    if ((error as { code?: number })?.code === 11000) {
      return NextResponse.json(
        { error: "A connection request already exists." },
        { status: 409 },
      );
    }
    return serverError(error, "POST /api/connections");
  }
}

export async function PATCH(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized();
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    if (!isValidId(body.id)) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    if (!["accepted", "declined"].includes(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    await connectDb();
    const connection = await Connection.findOneAndUpdate(
      { _id: body.id, receiverId: me.id, status: "pending" },
      { status: body.status },
      { new: true },
    );
    if (!connection) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }

    if (body.status === "accepted") {
      const actor = await User.findById(me.id).select("name").lean();
      await notify(
        String(connection.requesterId),
        "connection_accepted",
        `${actor?.name || "Someone"} accepted your connection request.`,
        "/network",
        me.id,
      );
    }
    return NextResponse.json({ connection: await populatedConnection(connection._id) });
  } catch (error) {
    return serverError(error, "PATCH /api/connections");
  }
}
