import { NextResponse } from "next/server";
import { connectDb } from "@/lib/server/db";
import { EscrowOrder, Message, Post, SavedPost, User } from "@/lib/server/models";
import { notify } from "@/lib/server/notify";
import { ensureAdmin } from "@/lib/server/admin";
import { getAuthUser, readJson, serverError, unauthorized } from "@/lib/server/http";
import { isValidId, serializePost, toIso } from "@/lib/server/serialize";

/** Returns the admin user id, or a NextResponse error (401/403). */
async function requireAdmin() {
  const me = await getAuthUser();
  if (!me) return { error: unauthorized() };
  await connectDb();
  // Live DB role check: a demoted/banned admin's JWT must not keep working.
  const actor = await User.findById(me.id).select("role banned email").lean();
  if (!actor || !(await ensureAdmin(actor))) {
    return {
      error: NextResponse.json({ error: "Admin access only." }, { status: 403 }),
    };
  }
  return { me };
}

export async function GET() {
  try {
    const { me, error } = await requireAdmin();
    if (error || !me) return error;

    const [users, posts, gigs, messages, userRows, postRows, escrowRows] = await Promise.all([
      User.countDocuments({}),
      Post.countDocuments({}),
      Post.countDocuments({ postType: "gig" }),
      Message.countDocuments({}),
      User.find({})
        .select("name email role verified banned emailVerified createdAt")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Post.find({})
        .sort({ createdAt: -1 })
        .limit(20)
        .populate("authorId", "name role avatarUrl verified")
        .populate("comments.authorId", "name role avatarUrl")
      .populate("likes", "name avatarUrl")
        .lean(),
      EscrowOrder.find({})
        .sort({ createdAt: -1 })
        .limit(50)
        .populate("postId", "title")
        .populate("buyerId", "name email")
        .populate("sellerId", "name email")
        .lean(),
    ]);

    let saved = new Set<string>();
    if (postRows.length > 0) {
      const rows = await SavedPost.find({
        userId: me.id,
        postId: { $in: postRows.map((post: { _id: unknown }) => post._id) },
      }).select("postId").lean();
      saved = new Set(rows.map((row: { postId: unknown }) => String(row.postId)));
    }

    return NextResponse.json({
      stats: { users, posts, gigs, messages },
      users: userRows.map((user: Record<string, any>) => ({
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        verified: Boolean(user.verified),
        banned: Boolean(user.banned),
        email_verified: Boolean(user.emailVerified),
        created_at: toIso(user.createdAt),
      })),
      posts: postRows.map((post: { _id: unknown }) =>
        serializePost(post, saved.has(String(post._id))),
      ),
      escrows: escrowRows.map((row: Record<string, any>) => ({
        id: String(row._id),
        post_id: String(row.postId?._id || row.postId),
        post_title: row.postId?.title || null,
        buyer_name: row.buyerId?.name || null,
        seller_name: row.sellerId?.name || null,
        amount_pkr: row.amountPkr,
        method: row.method,
        payer_number: row.payerNumber,
        tid: row.tid,
        status: row.status,
        admin_note: row.adminNote || null,
        created_at: toIso(row.createdAt),
      })),
    });
  } catch (error) {
    return serverError(error, "GET /api/admin");
  }
}

export async function PATCH(request: Request) {
  try {
    const { me, error } = await requireAdmin();
    if (error || !me) return error;

    const body = await readJson(request);

    // Escrow verification queue: pending_verification -> funded/rejected,
    // funded -> released/refunded. Every step notifies both parties.
    if (body.escrow_id) {
      if (!isValidId(body.escrow_id)) {
        return NextResponse.json({ error: "Invalid escrow order." }, { status: 400 });
      }
      const transitions: Record<string, string[]> = {
        pending_verification: ["funded", "rejected"],
        funded: ["released", "refunded"],
      };
      const order = await EscrowOrder.findById(body.escrow_id)
        .populate("postId", "title")
        .lean();
      if (!order) {
        return NextResponse.json({ error: "Escrow order not found." }, { status: 404 });
      }
      const next = String(body.escrow_status || "");
      if (!(transitions[order.status] || []).includes(next)) {
        return NextResponse.json(
          { error: `Cannot move this payment from ${order.status} to ${next || "that state"}.` },
          { status: 400 },
        );
      }
      const note = String(body.admin_note || "").trim().slice(0, 500);
      await EscrowOrder.findByIdAndUpdate(body.escrow_id, {
        status: next,
        ...(note ? { adminNote: note } : {}),
      });
      const title = (order.postId as { title?: string } | null)?.title || "the gig";
      const amount = `PKR ${Number(order.amountPkr).toLocaleString("en-US")}`;
      const messages: Record<string, [string, string]> = {
        funded: [
          `Your ${amount} escrow payment for "${title}" is verified and held safely.`,
          `Escrow for "${title}" is funded (${amount}). You can start work.`,
        ],
        rejected: [
          `Your escrow payment for "${title}" could not be verified. ${note || "Please check the TID and contact Talaash."}`,
          `A submitted escrow payment for "${title}" was rejected after verification.`,
        ],
        released: [
          `Your ${amount} escrow for "${title}" has been released to the seller.`,
          `Your ${amount} escrow for "${title}" has been released. Talaash will transfer it to your JazzCash/Easypaisa number.`,
        ],
        refunded: [
          `Your ${amount} escrow for "${title}" has been refunded.`,
          `The ${amount} escrow for "${title}" was refunded to the buyer.`,
        ],
      };
      const [buyerText, sellerText] = messages[next];
      await notify(String(order.buyerId), "escrow", buyerText, `/explore/${String((order.postId as { _id?: unknown })?._id || order.postId)}`);
      await notify(String(order.sellerId), "escrow", sellerText, `/explore/${String((order.postId as { _id?: unknown })?._id || order.postId)}`);
      return NextResponse.json({ ok: true, status: next });
    }

    if (!isValidId(body.user_id)) {
      return NextResponse.json({ error: "Invalid user." }, { status: 400 });
    }
    const patch: Record<string, boolean> = {};
    if (typeof body.banned === "boolean") patch.banned = body.banned;
    if (typeof body.verified === "boolean") patch.verified = body.verified;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { error: "Pass banned and/or verified as true or false." },
        { status: 400 },
      );
    }
    if (body.user_id === me.id && patch.banned === true) {
      return NextResponse.json(
        { error: "You cannot ban your own account." },
        { status: 400 },
      );
    }

    const user = await User.findByIdAndUpdate(body.user_id, patch, { new: true })
      .select("_id")
      .lean();
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "PATCH /api/admin");
  }
}
