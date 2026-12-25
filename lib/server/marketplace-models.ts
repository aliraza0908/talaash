import { Schema, models, model } from "mongoose";
import { LIMITS } from "@/lib/limits";

// Fiverr-style orders/reviews/briefs. Payment stays manual JazzCash/
// Easypaisa TID escrow (EscrowOrder) — no card gateway is claimed.
const orderSchema = new Schema({
  gigId: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  escrowId: { type: Schema.Types.ObjectId, ref: "EscrowOrder", default: null },
  briefId: { type: Schema.Types.ObjectId, ref: "Brief", default: null },
  packageSnapshot: { type: Schema.Types.Mixed, required: true },
  extrasSnapshot: { type: [Schema.Types.Mixed], default: [] },
  totalPkr: { type: Number, required: true, min: 1, max: LIMITS.priceMax },
  requirementAnswers: { type: [{ question: { type: String, maxlength: 200 }, answer: { type: String, maxlength: 2000 } }], default: [] },
  status: { type: String, enum: ["pending_payment", "in_progress", "delivered", "revision_requested", "completed", "cancelled", "disputed"], default: "pending_payment", index: true },
  dueAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  revisionsUsed: { type: Number, default: 0 },
  delivery: { message: { type: String, maxlength: 3000 }, files: { type: [{ url: { type: String, maxlength: 500 }, name: { type: String, maxlength: 160 } }], default: [] } },
  disputeReason: { type: String, maxlength: 1000 },
  timeline: { type: [{ event: { type: String, maxlength: 60 }, note: { type: String, maxlength: 500 }, at: { type: Date, default: Date.now } }], default: [] },
}, { timestamps: true });
orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1 });

const reviewSchema = new Schema({
  orderId: { type: Schema.Types.ObjectId, ref: "MarketOrder", required: true, unique: true },
  gigId: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  communication: { type: Number, min: 1, max: 5 },
  quality: { type: Number, min: 1, max: 5 },
  value: { type: Number, min: 1, max: 5 },
  text: { type: String, maxlength: 1500 },
  helpfulBy: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
}, { timestamps: true });

const briefSchema = new Schema({
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, required: true, maxlength: 3000 },
  category: { type: String, maxlength: 60, index: true },
  budgetPkr: { type: Number, min: 100, max: LIMITS.priceMax },
  deadlineDays: { type: Number, min: 1, max: 90 },
  skills: { type: [{ type: String, maxlength: LIMITS.skill }], default: [] },
  status: { type: String, enum: ["open", "closed"], default: "open", index: true },
}, { timestamps: true });

const briefOfferSchema = new Schema({
  briefId: { type: Schema.Types.ObjectId, ref: "Brief", required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  pricePkr: { type: Number, required: true, min: 100, max: LIMITS.priceMax },
  deliveryDays: { type: Number, required: true, min: 1, max: 90 },
  message: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
}, { timestamps: true });
briefOfferSchema.index({ briefId: 1, sellerId: 1 }, { unique: true });

export const MarketOrder = models.MarketOrder || model("MarketOrder", orderSchema);
export const Review = models.Review || model("Review", reviewSchema);
export const Brief = models.Brief || model("Brief", briefSchema);
export const BriefOffer = models.BriefOffer || model("BriefOffer", briefOfferSchema);
