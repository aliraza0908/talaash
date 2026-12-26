import { NextResponse } from "next/server";
import { EscrowOrder, Message, Post, Report, SavedPost, User } from "@/lib/server/models";
import { notify } from "@/lib/server/notify";
import { auditAdmin, requireAdmin } from "@/lib/server/admin-audit";
import { readJson, serverError } from "@/lib/server/http";
import { isValidId, serializePost, toIso } from "@/lib/server/serialize";
import { CARD_REJECT_REASONS, duplicateRollFlag, studentVerification } from "@/lib/server/student-verification";
import { sendTemplated } from "@/lib/server/email";
import { companyDecisionEmail, escrowEmail, studentDecisionEmail } from "@/lib/server/email-templates";
import { MarketOrder } from "@/lib/server/marketplace-models";

// Admin gate is the shared requireAdmin() in lib/server/admin-audit.ts:
// live DB role check (a demoted/banned admin's JWT stops working) plus
// ADMIN_EMAIL promotion. Every view/action below writes an audit log.
export async function GET(request: Request) {
  try {
    const { me, actor, error } = await requireAdmin();
    if (error || !me || !actor) return error;
    await auditAdmin(actor, "admin.dashboard.view", { request });

    const [users, posts, gigs, messages, userRows, postRows, escrowRows, cardRows] = await Promise.all([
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
        .populate("authorId", "name role avatarUrl verified institute degree semester headline companyName companyType industry studentVerificationMethod studentVerificationStatus")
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
      // Student-card queue: pending first. Card image URL is returned
      // ONLY in this admin response, never on public profiles.
      User.find({ studentVerificationMethod: "card", studentVerificationStatus: { $in: ["pending", "rejected", "approved"] } })
        .select("name email institute degree semester rollNumber studentCardUrl studentCardUploadId studentVerificationStatus studentCardSubmittedAt studentCardReviewedAt studentCardRejectionReason avatarUrl")
        .sort({ studentCardSubmittedAt: 1 })
        .limit(100)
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

    const cardQueue = await Promise.all(
      [...cardRows]
        // Oldest pending first so nobody waits behind newer applications.
        .sort((a: Record<string, any>, b: Record<string, any>) =>
          ((a.studentVerificationStatus === "pending" ? 0 : 1) - (b.studentVerificationStatus === "pending" ? 0 : 1)) ||
          (new Date(a.studentCardSubmittedAt || 0).getTime() - new Date(b.studentCardSubmittedAt || 0).getTime()))
        .map(async (row: Record<string, any>) => ({
          user_id: String(row._id),
          name: row.name,
          email: row.email,
          institute: row.institute || null,
          degree: row.degree || null,
          semester: row.semester || null,
          roll_number: row.rollNumber || null,
          card_url: (row.studentCardUploadId || row.studentCardUrl) ? `/api/admin/student-card?user_id=${row._id}` : null,
          status: row.studentVerificationStatus,
          submitted_at: toIso(row.studentCardSubmittedAt),
          reviewed_at: toIso(row.studentCardReviewedAt),
          rejection_reason: row.studentCardRejectionReason || null,
          duplicate_roll: await duplicateRollFlag(row._id, row.institute, row.rollNumber),
        })),
    );
    const [companyRows, reportRows] = await Promise.all([
      User.find({ role: "Client", companyStatus: { $in: ["pending", "rejected", "approved"] } })
        .select("name email companyName companyType industry city description companyStatus companyRejectionReason createdAt avatarUrl")
        .sort({ createdAt: -1 }).limit(100).lean(),
      Report.find({ status: "open" }).sort({ createdAt: -1 }).limit(100)
        .populate("reporterId", "name email").lean(),
    ]);
    return NextResponse.json({
      companies: companyRows.map((row: Record<string, any>) => ({
        user_id: String(row._id), name: row.name, email: row.email,
        company_name: row.companyName || null, company_type: row.companyType || null,
        industry: row.industry || null, city: row.city || null,
        description: row.description || null, status: row.companyStatus,
        rejection_reason: row.companyRejectionReason || null, created_at: toIso(row.createdAt),
      })),
      reports: reportRows.map((row: Record<string, any>) => ({
        id: String(row._id), target_type: row.targetType, target_id: String(row.targetId),
        reason: row.reason, reporter_name: row.reporterId?.name || null,
        reporter_email: row.reporterId?.email || null, created_at: toIso(row.createdAt),
      })),
      student_cards: cardQueue,
      student_cards_pending: cardQueue.filter((c: { status: string }) => c.status === "pending").length,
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
    const { me, actor, error } = await requireAdmin();
    if (error || !me || !actor) return error;

    const body = await readJson(request);

    // Bulk approve selected pending cards (launch-day queue).
    if (Array.isArray(body.student_card_bulk_approve_ids)) {
      const ids = body.student_card_bulk_approve_ids.filter((id: unknown) => isValidId(id)).slice(0, 100);
      if (!ids.length) return NextResponse.json({ error: "Select at least one pending card." }, { status: 400 });
      let approved = 0;
      for (const id of ids) {
        const student = await User.findOne({ _id: id, studentVerificationMethod: "card", studentVerificationStatus: "pending" });
        if (!student) continue;
        student.studentVerificationStatus = "approved";
        student.studentCardReviewedAt = new Date();
        student.studentCardRejectionReason = undefined;
        await student.save(); approved += 1;
        await notify(String(student._id), "student_verification",
          "Your student card is verified. Your Talaash account is fully active now.", "/profile", me.id);
        await sendTemplated(student.email, studentDecisionEmail(student.name, true)).catch(() => ({ sent: false }));
      }
      await auditAdmin(actor, "admin.student_card.bulk_approve", {
        targetType: "student_card", details: { requested: ids.length, approved }, request,
      });
      return NextResponse.json({ ok: true, approved });
    }

    // Student-card decision: approve unlocks the account + badge;
    // reject keeps browse-only access with a reason the student sees.
    if (body.student_card_user_id) {
      if (!isValidId(body.student_card_user_id)) {
        return NextResponse.json({ error: "Invalid student." }, { status: 400 });
      }
      const decision = String(body.student_card_decision || "");
      if (!["approved", "rejected"].includes(decision)) {
        return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
      }
      const reasonCode = String(body.student_card_reason_code || "");
      const note = String(body.student_card_reason || "").trim().slice(0, 400);
      const reason = reasonCode === "other" ? note : (CARD_REJECT_REASONS[reasonCode] || "");
      if (decision === "rejected" && !reason) {
        return NextResponse.json({ error: "Select a rejection reason so the student knows what to fix." }, { status: 400 });
      }
      const student = await User.findById(body.student_card_user_id);
      if (!student || student.studentVerificationMethod !== "card") {
        return NextResponse.json({ error: "Student-card application not found." }, { status: 404 });
      }
      student.studentVerificationStatus = decision;
      student.studentCardReviewedAt = new Date();
      student.studentCardRejectionReason = decision === "rejected" ? reason : undefined;
      await student.save();
      const text = decision === "approved"
        ? "Your student card is verified. Your Talaash account is fully active now."
        : `Your student card could not be approved: ${reason} Upload a clearer card photo from your profile.`;
      await notify(String(student._id), "student_verification", text, "/profile", me.id);
      await sendTemplated(student.email,
        studentDecisionEmail(student.name, decision === "approved", decision === "rejected" ? reason : undefined),
      ).catch(() => ({ sent: false }));
      await auditAdmin(actor, "admin.student_card.decision", {
        targetType: "user", targetId: String(student._id),
        details: { decision, reason_code: reasonCode || null }, request,
      });
      return NextResponse.json({ ok: true, status: decision });
    }

    // Company approval decision.
    if (body.company_user_id) {
      if (!isValidId(body.company_user_id)) return NextResponse.json({ error: "Invalid company." }, { status: 400 });
      const decision = String(body.company_decision || "");
      if (!["approved", "rejected"].includes(decision)) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
      const reason = String(body.company_reason || "").trim().slice(0, 500);
      if (decision === "rejected" && reason.length < 3) return NextResponse.json({ error: "Write a short reason." }, { status: 400 });
      const company = await User.findById(body.company_user_id);
      if (!company || company.role !== "Client") return NextResponse.json({ error: "Company account not found." }, { status: 404 });
      company.companyStatus = decision;
      company.companyReviewedAt = new Date();
      company.companyRejectionReason = decision === "rejected" ? reason : undefined;
      if (decision === "approved") company.verified = true;
      await company.save();
      const text = decision === "approved"
        ? "Your company page is approved. You can now post opportunities and gigs on Talaash."
        : `Your company page could not be approved: ${reason}`;
      await notify(String(company._id), "company_verification", text, "/profile", me.id);
      await sendTemplated(company.email,
        companyDecisionEmail(company.companyName || company.name, decision === "approved", decision === "rejected" ? reason : undefined),
      ).catch(() => ({ sent: false }));
      await auditAdmin(actor, "admin.company.decision", {
        targetType: "user", targetId: String(company._id),
        details: { decision }, request,
      });
      return NextResponse.json({ ok: true, status: decision });
    }
    // Report resolution.
    if (body.report_id) {
      if (!isValidId(body.report_id)) return NextResponse.json({ error: "Invalid report." }, { status: 400 });
      await Report.findByIdAndUpdate(body.report_id, { status: "resolved" });
      await auditAdmin(actor, "admin.report.resolve", {
        targetType: "report", targetId: String(body.report_id), request,
      });
      return NextResponse.json({ ok: true });
    }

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
      // Marketplace order follows its escrow: funded -> work starts,
      // rejected/refunded -> cancelled, released -> completed.
      const marketStatus = next === "funded" ? "in_progress" : next === "released" ? "completed" : "cancelled";
      await MarketOrder.updateMany(
        { escrowId: body.escrow_id, status: { $nin: ["completed", "cancelled", "disputed"] } },
        { status: marketStatus, ...(marketStatus === "completed" ? { completedAt: new Date() } : {}),
          $push: { timeline: { event: `escrow_${next}`, at: new Date() } } },
      );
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
      const escrowLink = `/explore/${String((order.postId as { _id?: unknown })?._id || order.postId)}`;
      await notify(String(order.buyerId), "escrow", buyerText, escrowLink);
      await notify(String(order.sellerId), "escrow", sellerText, escrowLink);
      const escrowHeadings: Record<string, string> = {
        funded: "Escrow payment verified", rejected: "Escrow payment not verified",
        released: "Escrow released", refunded: "Escrow refunded",
      };
      const parties = await User.find({ _id: { $in: [order.buyerId, order.sellerId] } })
        .select("name email emailVerified banned").lean();
      for (const party of parties as any[]) {
        if (!party.email || !party.emailVerified || party.banned) continue;
        const mine = String(party._id) === String(order.buyerId) ? buyerText : sellerText;
        await sendTemplated(party.email, escrowEmail(party.name, escrowHeadings[next], mine, escrowLink))
          .catch(() => ({ sent: false }));
      }
      await auditAdmin(actor, "admin.escrow.transition", {
        targetType: "escrow", targetId: String(body.escrow_id),
        details: { from: order.status, to: next, amount_pkr: order.amountPkr }, request,
      });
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
    await auditAdmin(actor, "admin.user.patch", {
      targetType: "user", targetId: String(body.user_id),
      details: { ...patch }, request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError(error, "PATCH /api/admin");
  }
}
