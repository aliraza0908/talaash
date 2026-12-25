import mongoose, { Schema, models, model } from "mongoose";
import { LIMITS } from "@/lib/limits";

const userSchema = new Schema({
  name: { type: String, required: true, maxlength: LIMITS.name },
  email: { type: String, required: true, unique: true, lowercase: true, index: true, maxlength: LIMITS.email },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["Student", "Client", "Professor", "Admin"], default: "Student", index: true },
  emailVerified: { type: Date, default: null },
  institute: { type: String, maxlength: LIMITS.institute },
  degree: { type: String, maxlength: LIMITS.degree },
  semester: { type: String, maxlength: LIMITS.semester },
  city: { type: String, maxlength: LIMITS.city },
  skills: { type: [{ type: String, maxlength: LIMITS.skill }], default: [] },
  bio: { type: String, maxlength: LIMITS.bio },
  workWanted: { type: String, maxlength: LIMITS.workWanted },
  companyName: { type: String, maxlength: LIMITS.companyName },
  companyType: { type: String, maxlength: LIMITS.companyType },
  industry: { type: String, maxlength: LIMITS.industry },
  description: { type: String, maxlength: LIMITS.description },
  avatarUrl: { type: String, maxlength: LIMITS.avatarUrl },
  verified: { type: Boolean, default: false },
  // Student verification: "email" = university email domain proves the
  // institute; "card" = student-card photo reviewed by an admin.
  // studentCardUrl is PRIVATE: only the admin API ever returns it.
  studentVerificationMethod: { type: String, enum: ["email", "card", null], default: null },
  studentVerificationStatus: { type: String, enum: ["not_required", "pending", "approved", "rejected"], default: "not_required", index: true },
  rollNumber: { type: String, maxlength: LIMITS.rollNumber, uppercase: true, trim: true },
  studentCardUrl: { type: String, maxlength: LIMITS.avatarUrl },
  studentCardSubmittedAt: { type: Date, default: null },
  studentCardReviewedAt: { type: Date, default: null },
  studentCardRejectionReason: { type: String, maxlength: 500 },
  banned: { type: Boolean, default: false },
}, { timestamps: true });

userSchema.index({ institute: 1, rollNumber: 1 });

const otpSchema = new Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  codeHash: { type: String, required: true },
  purpose: { type: String, enum: ["signup", "login", "reset"], default: "signup" },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

const postSchema = new Schema({
  authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  postType: { type: String, enum: ["post", "project", "gig", "request"], default: "post", index: true },
  title: { type: String, maxlength: LIMITS.postTitle },
  body: { type: String, required: true, maxlength: LIMITS.postBody },
  price: { type: Number, min: 0, max: LIMITS.priceMax },
  media: { type: [{ url: { type: String, maxlength: LIMITS.mediaUrl }, type: { type: String, maxlength: LIMITS.mediaType }, name: { type: String, maxlength: LIMITS.mediaName } }], default: [] },
  likes: [{ type: Schema.Types.ObjectId, ref: "User" }],
  comments: [{ authorId: { type: Schema.Types.ObjectId, ref: "User" }, body: { type: String, maxlength: LIMITS.comment }, createdAt: { type: Date, default: Date.now } }],
}, { timestamps: true });
postSchema.index({ createdAt: -1 });

const connectionSchema = new Schema({
  requesterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  receiverId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
}, { timestamps: true });
connectionSchema.index({ requesterId: 1, receiverId: 1 }, { unique: true });

const conversationSchema = new Schema({
  memberIds: [{ type: Schema.Types.ObjectId, ref: "User", index: true }],
  lastMessageAt: Date,
}, { timestamps: true });

const messageSchema = new Schema({
  conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
  senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, default: "", maxlength: LIMITS.message },
  attachmentUrl: { type: String, default: null, maxlength: 500 },
  attachmentName: { type: String, default: null, maxlength: 160 },
  attachmentType: { type: String, enum: ["image", "pdf", null], default: null },
  attachmentSize: { type: Number, default: null, min: 0, max: 10485760 },
  readAt: Date,
}, { timestamps: true });

const notificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User" },
  type: String, text: String, link: String, read: { type: Boolean, default: false },
}, { timestamps: true });

const followSchema = new Schema({
  followerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  followingId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
}, { timestamps: true });
followSchema.index({ followerId: 1, followingId: 1 }, { unique: true });

const savedPostSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  postId: { type: Schema.Types.ObjectId, ref: "Post", required: true },
}, { timestamps: true });
savedPostSchema.index({ userId: 1, postId: 1 }, { unique: true });

const escrowSchema = new Schema({
  postId: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  amountPkr: { type: Number, required: true, min: 1, max: LIMITS.priceMax },
  method: { type: String, enum: ["jazzcash", "easypaisa"], required: true },
  payerNumber: { type: String, required: true, maxlength: 15 },
  tid: { type: String, required: true, unique: true, maxlength: 30 },
  status: {
    type: String,
    enum: ["pending_verification", "funded", "released", "refunded", "rejected"],
    default: "pending_verification",
    index: true,
  },
  adminNote: { type: String, maxlength: 500 },
}, { timestamps: true });

export const User = models.User || model("User", userSchema);
export const OtpCode = models.OtpCode || model("OtpCode", otpSchema);
export const Post = models.Post || model("Post", postSchema);
export const Connection = models.Connection || model("Connection", connectionSchema);
export const Conversation = models.Conversation || model("Conversation", conversationSchema);
export const Message = models.Message || model("Message", messageSchema);
export const Notification = models.Notification || model("Notification", notificationSchema);
export const Follow = models.Follow || model("Follow", followSchema);
export const SavedPost = models.SavedPost || model("SavedPost", savedPostSchema);
export const EscrowOrder = models.EscrowOrder || model("EscrowOrder", escrowSchema);
