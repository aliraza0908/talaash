import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { EscrowOrder, Post, User } from "@/lib/server/models";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, toIso } from "@/lib/server/serialize";
import { notify } from "@/lib/server/notify";
import { LIMITS } from "@/lib/limits";
import { verificationGate } from "@/lib/server/student-verification";
import { sendTemplated } from "@/lib/server/email";
import { escrowEmail } from "@/lib/server/email-templates";

// Manual JazzCash/Easypaisa escrow, same pattern as the Talaash app:
// buyer pays the Talaash escrow number, submits the TID here, an admin
// verifies it (PATCH /api/admin) before the order is marked funded.
// No card gateway exists; nothing here charges a card.

function serializeEscrow(row: Record<string, any>) {
  return {
    id: String(row._id),
    post_id: String(row.postId?._id || row.postId),
    post_title: row.postId?.title || null,
    buyer_id: String(row.buyerId?._id || row.buyerId),
    buyer_name: row.buyerId?.name || null,
    seller_id: String(row.sellerId?._id || row.sellerId),
    seller_name: row.sellerId?.name || null,
    amount_pkr: row.amountPkr,
    method: row.method,
    payer_number: row.payerNumber,
    tid: row.tid,
    status: row.status,
    admin_note: row.adminNote || null,
    created_at: toIso(row.createdAt),
  };
}

export async function GET() {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to see your payments.");
    await connectDb();
    const rows = await EscrowOrder.find({
      $or: [{ buyerId: me.id }, { sellerId: me.id }],
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("postId", "title")
      .populate("buyerId", "name")
      .populate("sellerId", "name")
      .lean();
    return NextResponse.json({ escrows: rows.map(serializeEscrow) });
  } catch (error) {
    return serverError(error, "GET /api/escrow");
  }
}

export async function POST(request: Request) {
  try {
    const me = await getAuthUser();
    if (!me) return unauthorized("Sign in to fund escrow.");
    const gate = await verificationGate(me.id); if (gate) return gate;
    const body = await readJson(request);
    const postId = String(body.post_id || "");
    const method = String(body.method || "");
    const tid = String(body.tid || "").trim();
    const payerNumber = String(body.payer_number || "").replace(/[\s-]/g, "");
    const amount = Number(body.amount_pkr);

    if (!isValidId(postId)) {
      return NextResponse.json({ error: "Invalid gig." }, { status: 400 });
    }
    if (method !== "jazzcash" && method !== "easypaisa") {
      return NextResponse.json(
        { error: "Choose JazzCash or Easypaisa." },
        { status: 400 },
      );
    }
    if (!/^[A-Za-z0-9-]{6,30}$/.test(tid)) {
      return NextResponse.json(
        { error: "Enter a valid Transaction ID (TID) from your receipt." },
        { status: 400 },
      );
    }
    if (!/^03\d{9}$/.test(payerNumber)) {
      return NextResponse.json(
        { error: "Enter the JazzCash/Easypaisa number you paid from (03XX-XXXXXXX)." },
        { status: 400 },
      );
    }
    if (!Number.isFinite(amount) || amount < 1 || amount > LIMITS.priceMax) {
      return NextResponse.json(
        { error: `Amount must be between PKR 1 and PKR ${LIMITS.priceMax.toLocaleString("en-US")}.` },
        { status: 400 },
      );
    }

    await connectDb();
    const [post, buyer] = await Promise.all([
      Post.findById(postId).select("authorId postType title").lean(),
      User.findById(me.id).select("banned emailVerified").lean(),
    ]);
    if (!post) return NextResponse.json({ error: "Gig not found." }, { status: 404 });
    if (post.postType !== "gig" && post.postType !== "request") {
      return NextResponse.json(
        { error: "Escrow is only available on gigs and requests." },
        { status: 400 },
      );
    }
    if (!buyer || buyer.banned || !buyer.emailVerified) {
      return NextResponse.json(
        { error: "Verify your email before funding escrow." },
        { status: 403 },
      );
    }
    const sellerId = String(post.authorId);
    if (sellerId === me.id) {
      return NextResponse.json(
        { error: "You cannot fund escrow on your own gig." },
        { status: 400 },
      );
    }
    const duplicate = await EscrowOrder.findOne({ tid }).select("_id").lean();
    if (duplicate) {
      return NextResponse.json(
        { error: "This Transaction ID has already been submitted." },
        { status: 409 },
      );
    }

    const created = await EscrowOrder.create({
      postId,
      buyerId: me.id,
      sellerId,
      amountPkr: Math.round(amount),
      method,
      payerNumber,
      tid,
    });
    await notify(
      sellerId,
      "escrow",
      `A buyer submitted a ${method === "jazzcash" ? "JazzCash" : "Easypaisa"} payment of PKR ${Math.round(amount).toLocaleString("en-US")} for "${post.title || "your gig"}". It is pending admin verification.`,
      `/explore/${postId}`,
      me.id,
    );
    const escrowParties = await User.find({ _id: { $in: [me.id, sellerId] } })
      .select("name email emailVerified banned").lean();
    for (const party of escrowParties as Record<string, any>[]) {
      if (!party.email || !party.emailVerified || party.banned) continue;
      const isBuyer = String(party._id) === me.id;
      await sendTemplated(party.email, escrowEmail(party.name,
        isBuyer ? "Escrow payment submitted" : "Escrow payment received for verification",
        isBuyer
          ? `Your ${method === "jazzcash" ? "JazzCash" : "Easypaisa"} payment of PKR ${Math.round(amount).toLocaleString("en-US")} for "${post.title || "the gig"}" was submitted. Talaash will verify the Transaction ID and email you when it is held safely.`
          : `A buyer submitted a ${method === "jazzcash" ? "JazzCash" : "Easypaisa"} payment of PKR ${Math.round(amount).toLocaleString("en-US")} for "${post.title || "your gig"}". It is pending admin verification — start work only after the funded email.`,
        `/explore/${postId}`)).catch(() => undefined);
    }
    const row = await EscrowOrder.findById(created._id)
      .populate("postId", "title")
      .populate("buyerId", "name")
      .populate("sellerId", "name")
      .lean();
    return NextResponse.json({ escrow: serializeEscrow(row as Record<string, any>) }, { status: 201 });
  } catch (error) {
    return serverError(error, "POST /api/escrow");
  }
}
