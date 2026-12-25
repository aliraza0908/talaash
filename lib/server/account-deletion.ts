import mongoose from "mongoose";
import { connectDb } from "./db";
import {
  Application, Connection, Conversation, EscrowOrder, Follow, Message,
  Notification, Opportunity, OpportunityApplication, OpportunityReport,
  OtpCode, PendingMedia, Post, PrivateUpload, Report, SavedPost, User,
} from "./models";
import { Brief, BriefOffer, MarketOrder, Review } from "./marketplace-models";
import { Referral, ReferralClick, ReferralProfile } from "./referral-models";
import {
  ChallengeEntry, ProfileView, RetentionSettings, SkillEndorsement,
} from "./retention-models";
import { PostImpression, SearchAppearance } from "./analytics-models";
import { AdminAuditLog } from "./admin-audit";
import {
  ACTIVE_ESCROW_STATUSES, ACTIVE_ORDER_STATUSES, deletionBlockers,
} from "@/lib/account-deletion";

// Permanent account deletion engine (25 Dec 2026, Ali's order).
//
// Deletes the user and everything tied to them across every collection,
// permanently, with no grace period. The single retained trace is the
// anonymized completed/cancelled order + escrow ledger (amount, TID,
// status — payer number and all text scrubbed) plus one PII-free audit
// line. Deletion is refused while money is in escrow or an order is
// active, so nobody can delete their way out of a live payment.

type Id = mongoose.Types.ObjectId;

export async function deletionBlockerCounts(userId: string) {
  await connectDb();
  const uid = new mongoose.Types.ObjectId(userId);
  const [user, activeOrders, activeEscrow] = await Promise.all([
    User.findById(uid).select("role").lean() as Promise<{ role?: string } | null>,
    MarketOrder.countDocuments({
      $or: [{ buyerId: uid }, { sellerId: uid }],
      status: { $in: [...ACTIVE_ORDER_STATUSES] },
    }),
    EscrowOrder.countDocuments({
      $or: [{ buyerId: uid }, { sellerId: uid }],
      status: { $in: [...ACTIVE_ESCROW_STATUSES] },
    }),
  ]);
  return { activeOrders, activeEscrow, isAdmin: user?.role === "Admin" };
}

export async function getDeletionBlockers(userId: string): Promise<string[]> {
  return deletionBlockers(await deletionBlockerCounts(userId));
}

function cloudinaryUrls(values: unknown[]): string[] {
  const urls = new Set<string>();
  for (const value of values) {
    if (typeof value === "string" && value.startsWith("https://res.cloudinary.com/")) {
      urls.add(value.slice(0, 500));
    }
  }
  return [...urls];
}

/**
 * Run the permanent deletion. Caller must have verified password + OTP +
 * typed DELETE and checked blockers; blockers are re-checked here so a
 * race (order funded between check and delete) cannot slip through.
 * Returns per-area deleted counts for the audit line and the response.
 */
export async function deleteAccountPermanently(userId: string) {
  await connectDb();
  const uid: Id = new mongoose.Types.ObjectId(userId);
  const user = await User.findById(uid).lean() as Record<string, any> | null;
  if (!user) return null;
  const blockers = await getDeletionBlockers(userId);
  if (blockers.length) return { blocked: blockers };

  const counts: Record<string, number> = {};
  const tally = (key: string, result: { deletedCount?: number }) => {
    counts[key] = (counts[key] || 0) + (result.deletedCount || 0);
  };

  // ---- Collect ids + media before anything is removed -----------------
  const ownPosts = await Post.find({ authorId: uid }).select("_id media").lean() as any[];
  const ownPostIds = ownPosts.map((p) => p._id);
  const ownOpps = await Opportunity.find({ posterId: uid }).select("_id").lean() as any[];
  const ownOppIds = ownOpps.map((o) => o._id);
  const ownBriefs = await Brief.find({ buyerId: uid }).select("_id").lean() as any[];
  const ownBriefIds = ownBriefs.map((b) => b._id);
  const conversations = await Conversation.find({ memberIds: uid }).select("_id").lean() as any[];
  const conversationIds = conversations.map((c) => c._id);
  const messages = conversationIds.length
    ? await Message.find({ conversationId: { $in: conversationIds } }).select("attachmentUrl").lean() as any[]
    : [];
  const orders = await MarketOrder.find({ $or: [{ buyerId: uid }, { sellerId: uid }] })
    .select("delivery").lean() as any[];

  const mediaUrls = cloudinaryUrls([
    user.avatarUrl, user.coverUrl, user.studentCardUrl,
    ...(Array.isArray(user.featured) ? user.featured.map((f: any) => f?.mediaUrl) : []),
    ...ownPosts.flatMap((p) => (p.media || []).map((m: any) => m?.url)),
    ...messages.map((m) => m.attachmentUrl),
    ...orders.flatMap((o) => (o.delivery?.files || []).map((f: any) => f?.url)),
  ]);

  // ---- Anonymize the retained ledger (completed/cancelled only; active
  // states were blocked above, so every remaining row is final) ---------
  const ledgerOrders = await MarketOrder.updateMany(
    { $or: [{ buyerId: uid }, { sellerId: uid }] },
    {
      $set: {
        requirementAnswers: [],
        "delivery.message": "",
        "delivery.files": [],
        disputeReason: "",
        "timeline.$[].note": "",
      },
    },
  );
  counts.orders_anonymized = ledgerOrders.modifiedCount || 0;
  const ledgerEscrow = await EscrowOrder.updateMany(
    { $or: [{ buyerId: uid }, { sellerId: uid }] },
    { $set: { payerNumber: "deleted", adminNote: "" } },
  );
  counts.escrow_anonymized = ledgerEscrow.modifiedCount || 0;

  // ---- Content + applications ------------------------------------------
  tally("applications", await Application.deleteMany({
    $or: [{ applicantId: uid }, { ownerId: uid }, { postId: { $in: ownPostIds } }],
  }));
  tally("opportunity_applications", await OpportunityApplication.deleteMany({
    $or: [{ applicantId: uid }, { opportunityId: { $in: ownOppIds } }],
  }));
  tally("opportunity_reports", await OpportunityReport.deleteMany({
    $or: [{ reporterId: uid }, { opportunityId: { $in: ownOppIds } }],
  }));
  tally("opportunities", await Opportunity.deleteMany({ posterId: uid }));
  tally("brief_offers", await BriefOffer.deleteMany({
    $or: [{ sellerId: uid }, { briefId: { $in: ownBriefIds } }],
  }));
  tally("briefs", await Brief.deleteMany({ buyerId: uid }));
  tally("reviews", await Review.deleteMany({
    $or: [{ buyerId: uid }, { sellerId: uid }, { gigId: { $in: ownPostIds } }],
  }));
  tally("saved_posts", await SavedPost.deleteMany({
    $or: [{ userId: uid }, { postId: { $in: ownPostIds } }],
  }));
  tally("reports", await Report.deleteMany({
    $or: [
      { reporterId: uid },
      { targetType: "user", targetId: uid },
      { targetType: "post", targetId: { $in: ownPostIds } },
    ],
  }));
  // Reposts of my content and my footprint on other people's posts.
  tally("reposts", await Post.deleteMany({ repostOf: { $in: ownPostIds } }));
  await Post.updateMany(
    { authorId: { $ne: uid } },
    {
      $pull: {
        comments: { authorId: uid },
        likes: uid,
        reactions: { userId: uid },
        "pollOptions.$[].votes": uid,
      },
    },
  );
  tally("posts", await Post.deleteMany({ authorId: uid }));

  // ---- Social graph, messages, notifications ---------------------------
  tally("connections", await Connection.deleteMany({
    $or: [{ requesterId: uid }, { receiverId: uid }],
  }));
  tally("follows", await Follow.deleteMany({
    $or: [{ followerId: uid }, { followingId: uid }],
  }));
  tally("messages", conversationIds.length
    ? await Message.deleteMany({ conversationId: { $in: conversationIds } })
    : { deletedCount: 0 });
  tally("conversations", await Conversation.deleteMany({ memberIds: uid }));
  tally("notifications", await Notification.deleteMany({
    $or: [{ userId: uid }, { actorId: uid }],
  }));

  // ---- Referrals, retention, analytics ---------------------------------
  tally("referrals", await Referral.deleteMany({
    $or: [{ referrerId: uid }, { referredUserId: uid }],
  }));
  tally("referral_clicks", await ReferralClick.deleteMany({ referrerId: uid }));
  tally("referral_profile", await ReferralProfile.deleteMany({ userId: uid }));
  tally("profile_views", await ProfileView.deleteMany({
    $or: [{ viewerId: uid }, { viewedId: uid }],
  }));
  tally("endorsements", await SkillEndorsement.deleteMany({
    $or: [{ fromId: uid }, { toId: uid }],
  }));
  tally("challenge_entries", await ChallengeEntry.deleteMany({ userId: uid }));
  tally("retention_settings", await RetentionSettings.deleteMany({ userId: uid }));
  tally("post_impressions", await PostImpression.deleteMany({
    $or: [{ viewerId: uid }, { authorId: uid }, { postId: { $in: ownPostIds } }],
  }));
  tally("search_appearances", await SearchAppearance.deleteMany({
    $or: [{ searcherId: uid }, { viewedId: uid }],
  }));

  // ---- Private card, OTPs, references inside other profiles ------------
  tally("private_uploads", await PrivateUpload.deleteMany({
    $or: [
      { claimedBy: uid },
      ...(user.studentCardUploadId ? [{ _id: user.studentCardUploadId }] : []),
    ],
  }));
  tally("otp_codes", await OtpCode.deleteMany({ email: String(user.email || "").toLowerCase() }));
  await User.updateMany(
    { _id: { $ne: uid } },
    {
      $pull: {
        affiliations: { companyId: uid },
        recommendations: { fromId: uid },
        blockedUsers: uid,
        hiddenPostIds: { $in: ownPostIds },
      },
    },
  );

  // ---- Media cleanup queue: tracked rows the daily cron destroys on
  // Cloudinary (when its API secret is configured) now that no post
  // references these URLs. No user id is stored on the queue rows. ------
  let mediaQueued = 0;
  for (const url of mediaUrls) {
    try {
      await PendingMedia.updateOne(
        { url },
        { $set: { url, userId: null, expiresAt: new Date() } },
        { upsert: true },
      );
      mediaQueued += 1;
    } catch { /* one bad URL must not trap the deletion */ }
  }
  counts.media_queued_for_deletion = mediaQueued;
  tally("pending_media_rows", await PendingMedia.deleteMany({ userId: uid }));

  // ---- Scrub old audit traces, then one PII-free deletion event --------
  await AdminAuditLog.deleteMany({ adminId: uid });
  await AdminAuditLog.updateMany(
    { targetId: String(uid) },
    { $set: { details: {} }, $unset: { targetId: "" } },
  );

  // ---- The account itself, last -----------------------------------------
  tally("user", await User.deleteOne({ _id: uid }));

  try {
    await AdminAuditLog.create({
      adminId: uid, // pseudonymous id only; the user row no longer exists
      action: "account_deleted",
      targetType: "user",
      details: { counts },
    });
  } catch (error) {
    console.error("[account-deletion] audit event failed", error);
  }

  return { blocked: [] as string[], counts };
}
