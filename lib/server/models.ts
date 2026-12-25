import mongoose, { Schema, models, model } from "mongoose";
import { LIMITS } from "@/lib/limits";

const userSchema = new Schema({
  name: { type: String, required: true, maxlength: LIMITS.name },
  email: { type: String, required: true, unique: true, lowercase: true, index: true, maxlength: LIMITS.email },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["Student", "Client", "Professor", "Admin"], default: "Student", index: true },
  // Admin management: baseRole is restored when admin access is revoked.
  baseRole: { type: String, enum: ["Student", "Client", "Professor", null], default: null },
  adminLevel: { type: String, enum: ["super", "admin", null], default: null, index: true },
  adminPermissions: { type: [{ type: String, maxlength: 40 }], default: [] },
  adminAddedBy: { type: Schema.Types.ObjectId, ref: "User" },
  adminAddedAt: { type: Date, default: null },
  emailVerified: { type: Date, default: null },
  institute: { type: String, maxlength: LIMITS.institute },
  instituteKey: { type: String, maxlength: LIMITS.institute },
  degree: { type: String, maxlength: LIMITS.degree },
  semester: { type: String, maxlength: LIMITS.semester },
  city: { type: String, maxlength: LIMITS.city },
  skills: { type: [{ type: String, maxlength: LIMITS.skill }], default: [] },
  // Student CV fields. CGPA is optional and self-reported.
  cgpa: { type: Number, min: 0, max: 4, default: null },
  projects: {
    type: [{
      title: { type: String, required: true, maxlength: LIMITS.projectTitle },
      description: { type: String, required: true, maxlength: LIMITS.projectDescription },
      link: { type: String, maxlength: LIMITS.projectLink },
    }],
    default: [],
  },
  internships: {
    type: [{
      organization: { type: String, required: true, maxlength: LIMITS.internshipOrganization },
      role: { type: String, required: true, maxlength: LIMITS.internshipRole },
      duration: { type: String, required: true, maxlength: LIMITS.internshipDuration },
    }],
    default: [],
  },
  // People under a company: a student links their profile to a company
  // page (a Client account) with their role there. Self-declared.
  affiliations: {
    type: [{
      companyId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
      role: { type: String, required: true, maxlength: LIMITS.affiliationRole },
    }],
    default: [],
  },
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
  studentCardUrl: { type: String, maxlength: LIMITS.avatarUrl }, // legacy only, migrated to private storage on admin view
  studentCardUploadId: { type: Schema.Types.ObjectId, ref: "PrivateUpload" },
  studentCardSubmittedAt: { type: Date, default: null },
  studentCardReviewedAt: { type: Date, default: null },
  studentCardRejectionReason: { type: String, maxlength: 500 },
  banned: { type: Boolean, default: false },
  // Company approval: new Client accounts wait for admin approval before
  // posting opportunities/gigs/requests. Existing accounts (field absent)
  // are treated as approved so nobody already live breaks.
  companyStatus: { type: String, enum: ["pending", "approved", "rejected", "not_required"], default: "not_required", index: true },
  companyReviewedAt: { type: Date, default: null },
  companyRejectionReason: { type: String, maxlength: 500 },
  // Phone/WhatsApp: PRIVATE by default. Only shown publicly when the
  // owner explicitly opts in with showPhone. Never in search results.
  phone: { type: String, maxlength: 20 },
  showPhone: { type: Boolean, default: false },
  weeklyDigest: { type: Boolean, default: false },
  blockedUsers: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
  gender: { type: String, enum: ["female", "male", "other", null], default: null },
  province: { type: String, maxlength: 60 },
  // LinkedIn-style profile (25 Dec 2026): public username /u/<username>,
  // headline, cover banner, Open-to toggles, services, certifications.
  username: { type: String, lowercase: true, trim: true, maxlength: 30, unique: true, sparse: true, index: true },
  headline: { type: String, maxlength: 160 },
  coverUrl: { type: String, maxlength: LIMITS.avatarUrl },
  openTo: { type: [{ type: String, enum: ["work", "internship", "gigs"] }], default: [] },
  services: { type: [{ type: String, maxlength: 60 }], default: [] },
  certifications: {
    type: [{
      name: { type: String, required: true, maxlength: 120 },
      issuer: { type: String, maxlength: 120 },
      issued: { type: String, maxlength: 40 },
      credentialId: { type: String, maxlength: 80 },
      url: { type: String, maxlength: 300 },
    }],
    default: [],
  },
  // LinkedIn action-map (25 Dec 2026): featured, courses, extra education,
  // recommendations, catch-up signals, opportunity prefs, presence.
  featured: { type: [{ kind: { type: String, enum: ["post","article","link","media"], default: "link" }, title: { type: String, maxlength: 140 }, url: { type: String, maxlength: 500 }, postId: { type: Schema.Types.ObjectId, ref: "Post" }, mediaUrl: { type: String, maxlength: 500 } }], default: [] },
  courses: { type: [{ name: { type: String, maxlength: 140 }, provider: { type: String, maxlength: 100 } }], default: [] },
  educationExtra: { type: [{ school: { type: String, maxlength: 140 }, degree: { type: String, maxlength: 140 }, period: { type: String, maxlength: 60 } }], default: [] },
  recommendations: { type: [{ fromId: { type: Schema.Types.ObjectId, ref: "User" }, fromName: { type: String, maxlength: 80 }, fromAvatarUrl: { type: String, maxlength: 500 }, text: { type: String, maxlength: 1000 }, createdAt: { type: Date, default: Date.now } }], default: [] },
  website: { type: String, maxlength: 300 },
  birthdayMonth: { type: Number, min: 1, max: 12 },
  birthdayDay: { type: Number, min: 1, max: 31 },
  showBirthday: { type: Boolean, default: false },
  lastActiveAt: { type: Date, default: null },
  roleChangeAt: { type: Date, default: null },
  roleChangeLabel: { type: String, maxlength: 200 },
  hiddenPostIds: { type: [{ type: Schema.Types.ObjectId, ref: "Post" }], default: [] },
  savedOppIds: { type: [{ type: Schema.Types.ObjectId, ref: "Opportunity" }], default: [] },
  dismissedOppIds: { type: [{ type: Schema.Types.ObjectId, ref: "Opportunity" }], default: [] },
  oppPrefs: { types: { type: [{ type: String, enum: ["scholarship","internship","job","gig"] }], default: [] }, keywords: { type: String, maxlength: 200 }, alerts: { type: Boolean, default: false }, deadlineReminders: { type: Boolean, default: true }, whatsappReminders: { type: Boolean, default: false } },
}, { timestamps: true });

// One roll number, one account per institute. Partial: only card students
// carry a roll number, so email-verified/company accounts never collide.
userSchema.index({ instituteKey: 1, rollNumber: 1 }, { unique: true, partialFilterExpression: { instituteKey: { $type: "string" }, rollNumber: { $type: "string" } } });
userSchema.pre("save", function () {
  const self = this as unknown as { institute?: string; instituteKey?: string };
  self.instituteKey = self.institute ? self.institute.trim().toLowerCase().replace(/\s+/g, " ") : undefined;
});
userSchema.index({ skills: 1 });
userSchema.index({ city: 1 });
userSchema.index({ "affiliations.companyId": 1 });

const otpSchema = new Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  codeHash: { type: String, required: true },
  purpose: { type: String, enum: ["signup", "login", "reset", "delete"], default: "signup" },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

const postSchema = new Schema({
  authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  postType: { type: String, enum: ["post", "project", "gig", "request"], default: "post", index: true },
  title: { type: String, maxlength: LIMITS.postTitle },
  body: { type: String, required: true, maxlength: LIMITS.postBody },
  price: { type: Number, min: 0, max: LIMITS.priceMax },
  // Skills this gig/project/request needs; drives the skill-matched feed.
  skills: { type: [{ type: String, maxlength: LIMITS.skill }], default: [] },
  media: { type: [{ url: { type: String, maxlength: LIMITS.mediaUrl }, type: { type: String, maxlength: LIMITS.mediaType }, name: { type: String, maxlength: LIMITS.mediaName } }], default: [] },
  likes: [{ type: Schema.Types.ObjectId, ref: "User" }],
  reactions: { type: [{ userId: { type: Schema.Types.ObjectId, ref: "User" }, type: { type: String, enum: ["like","celebrate","support","love","insightful"], default: "like" } }], default: [] },
  kind: { type: String, enum: ["post","article","event","celebration","poll","document","opportunity","video","photo"], default: "post", index: true },
  audience: { type: String, enum: ["anyone","connections"], default: "anyone" },
  scheduledAt: { type: Date, default: null, index: true },
  repostOf: { type: Schema.Types.ObjectId, ref: "Post", default: null },
  linkUrl: { type: String, maxlength: 500 },
  eventAt: { type: Date, default: null },
  eventLocation: { type: String, maxlength: 160 },
  pollOptions: { type: [{ text: { type: String, maxlength: 120 }, votes: [{ type: Schema.Types.ObjectId, ref: "User" }] }], default: [] },
  comments: [{ authorId: { type: Schema.Types.ObjectId, ref: "User" }, body: { type: String, maxlength: LIMITS.comment }, createdAt: { type: Date, default: Date.now } }],
  // Fiverr-style gig fields (25 Dec 2026). Old gigs have none of these;
  // the API derives default Basic/Standard/Premium packages from price.
  category: { type: String, maxlength: 60, index: true },
  subcategory: { type: String, maxlength: 60 },
  gigStatus: { type: String, enum: ["active", "paused", "draft"], default: "active", index: true },
  packages: { type: [{ name: { type: String, enum: ["Basic", "Standard", "Premium"] }, title: { type: String, maxlength: 80 }, description: { type: String, maxlength: 500 }, pricePkr: { type: Number, min: 100, max: LIMITS.priceMax }, deliveryDays: { type: Number, min: 1, max: 90 }, revisions: { type: Number, min: 0, max: 20 }, features: [{ type: String, maxlength: 120 }] }], default: [] },
  extras: { type: [{ title: { type: String, maxlength: 100 }, pricePkr: { type: Number, min: 100, max: LIMITS.priceMax }, extraDays: { type: Number, min: 0, max: 30 } }], default: [] },
  faqs: { type: [{ question: { type: String, maxlength: 200 }, answer: { type: String, maxlength: 1000 } }], default: [] },
  requirements: { type: [{ type: String, maxlength: 200 }], default: [] },
  searchTags: { type: [{ type: String, maxlength: 40 }], default: [] },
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
  mutedBy: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
  hiddenFor: { type: [{ userId: { type: Schema.Types.ObjectId, ref: "User" }, at: { type: Date, default: Date.now } }], default: [] },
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
  muted: { type: Boolean, default: false },
  followerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // The followed account is a Client page.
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

// One-click apply: a student applies to a gig/project/request with their
// profile as the CV. The snapshot freezes the profile at apply time, so
// the owner sees exactly what was sent even if the profile changes later.
const applicationSchema = new Schema({
  postId: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
  applicantId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  status: { type: String, enum: ["submitted"], default: "submitted" },
  snapshot: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true });
applicationSchema.index({ postId: 1, applicantId: 1 }, { unique: true });

// Private uploads (student cards): bytes live in MongoDB, never a public
// URL. Unclaimed uploads expire after 24h (TTL) so failed registrations
// leave no orphan card photos behind.
const privateUploadSchema = new Schema({
  data: { type: Buffer, required: true },
  contentType: { type: String, required: true, maxlength: 40 },
  tokenHash: { type: String, required: true },
  claimedBy: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  expiresAt: { type: Date, default: null, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });
// Public media uploaded before its post exists: tracked so a cleanup job
// can report/delete orphans older than 24h.
const pendingMediaSchema = new Schema({
  url: { type: String, required: true, unique: true, maxlength: 500 },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  expiresAt: { type: Date, required: true, index: true },
}, { timestamps: true });

export const PrivateUpload = models.PrivateUpload || model("PrivateUpload", privateUploadSchema);
export const PendingMedia = models.PendingMedia || model("PendingMedia", pendingMediaSchema);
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
export const Application = models.Application || model("Application", applicationSchema);

const opportunitySchema = new Schema({
  posterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["scholarship", "internship", "job", "gig"], required: true, index: true },
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, required: true, maxlength: 3000 },
  organization: { type: String, maxlength: 120 },
  deadline: { type: Date, required: true, index: true },
  feePkr: { type: Number, default: 0, min: 0, max: LIMITS.priceMax },
  stipendPkr: { type: Number, min: 0, max: LIMITS.priceMax },
  externalUrl: { type: String, maxlength: 500 },
  sourceUrl: { type: String, maxlength: 500 },
  verifiedAt: { type: Date, default: null },
  status: { type: String, enum: ["pending", "approved", "rejected", "removed"], default: "pending", index: true },
  rejectionReason: { type: String, maxlength: 500 },
  eligibility: {
    gender: { type: String, enum: ["all", "female", "male"], default: "all" },
    province: { type: String, maxlength: 60 },
    city: { type: String, maxlength: 80 },
    minCgpa: { type: Number, min: 0, max: 4 },
    degree: { type: String, maxlength: 60 },
    minSemester: { type: Number, min: 1, max: 12 },
    maxSemester: { type: Number, min: 1, max: 12 },
  },
}, { timestamps: true });
opportunitySchema.index({ status: 1, deadline: 1 });

const oppApplicationSchema = new Schema({
  opportunityId: { type: Schema.Types.ObjectId, ref: "Opportunity", required: true, index: true },
  applicantId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  coverNote: { type: String, maxlength: 1000 },
  status: { type: String, enum: ["applied", "viewed", "shortlisted", "rejected", "accepted", "withdrawn"], default: "applied", index: true },
  // Application tracker: every status change with its time, so the
  // student can see exactly where their application has reached.
  viewedAt: { type: Date, default: null },
  statusHistory: { type: [{ status: { type: String, maxlength: 20 }, at: { type: Date, default: Date.now } }], default: [] },
}, { timestamps: true });
oppApplicationSchema.index({ opportunityId: 1, applicantId: 1 }, { unique: true });

const oppReportSchema = new Schema({
  opportunityId: { type: Schema.Types.ObjectId, ref: "Opportunity", required: true, index: true },
  reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ["open", "resolved"], default: "open", index: true },
}, { timestamps: true });

const reportSchema = new Schema({
  reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  targetType: { type: String, enum: ["user", "post"], required: true },
  targetId: { type: Schema.Types.ObjectId, required: true, index: true },
  reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ["open", "resolved"], default: "open", index: true },
}, { timestamps: true });
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1, status: 1 });

export const Report = models.Report || model("Report", reportSchema);
export const Opportunity = models.Opportunity || model("Opportunity", opportunitySchema);
export const OpportunityApplication = models.OpportunityApplication || model("OpportunityApplication", oppApplicationSchema);
export const OpportunityReport = models.OpportunityReport || model("OpportunityReport", oppReportSchema);

// Deadline reminders already sent (2-day and 1-day windows), so the
// daily cron never reminds the same student twice about one deadline.
const deadlineReminderSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  opportunityId: { type: Schema.Types.ObjectId, ref: "Opportunity", required: true, index: true },
  windowDays: { type: Number, enum: [1, 2], required: true },
}, { timestamps: true });
deadlineReminderSchema.index({ userId: 1, opportunityId: 1, windowDays: 1 }, { unique: true });
export const DeadlineReminder = models.DeadlineReminder || model("DeadlineReminder", deadlineReminderSchema);
