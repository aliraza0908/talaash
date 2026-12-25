import mongoose, { Schema, models, model } from "mongoose";

// Real dashboard analytics (25 Dec 2026). Every count shown is a row here
// (or in ProfileView). One row per actor -> target per PKT day, so refresh
// spam cannot inflate numbers. Rows expire after 90 days.

export function pktDay(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(date);
}

const expiry = {
  type: Date,
  default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  index: { expireAfterSeconds: 0 },
};

// A signed-in member saw this post in their feed (reported by the client
// when the card actually enters the viewport).
const postImpressionSchema = new Schema({
  viewerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  postId: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
  authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  day: { type: String, required: true, maxlength: 10 },
  expiresAt: expiry,
}, { timestamps: true });
postImpressionSchema.index({ viewerId: 1, postId: 1, day: 1 }, { unique: true });
postImpressionSchema.index({ authorId: 1, createdAt: -1 });

// This member appeared in another member's search results.
const searchAppearanceSchema = new Schema({
  searcherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  viewedId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  day: { type: String, required: true, maxlength: 10 },
  expiresAt: expiry,
}, { timestamps: true });
searchAppearanceSchema.index({ searcherId: 1, viewedId: 1, day: 1 }, { unique: true });
searchAppearanceSchema.index({ viewedId: 1, createdAt: -1 });

export const PostImpression = models.PostImpression || model("PostImpression", postImpressionSchema);
export const SearchAppearance = models.SearchAppearance || model("SearchAppearance", searchAppearanceSchema);
export { mongoose };
