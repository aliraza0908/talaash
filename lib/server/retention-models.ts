import mongoose, { Schema, models, model } from "mongoose";

// Retention collections live beside models.ts so this feature never has to
// rewrite the shared schema file. All counts shown to members are real rows.

// One row per viewer -> viewed profile per PKT day. The owner sees who
// viewed them; rows expire after 90 days so view history stays bounded.
const profileViewSchema = new Schema({
  viewerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  viewedId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  day: { type: String, required: true, maxlength: 10 },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    index: { expireAfterSeconds: 0 },
  },
}, { timestamps: true });
profileViewSchema.index({ viewerId: 1, viewedId: 1, day: 1 }, { unique: true });
profileViewSchema.index({ viewedId: 1, createdAt: -1 });

// A connection endorses one skill that is actually on the member's profile.
const skillEndorsementSchema = new Schema({
  fromId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  toId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  skill: { type: String, required: true, maxlength: 60 },
  skillKey: { type: String, required: true, maxlength: 60 },
}, { timestamps: true });
skillEndorsementSchema.index({ fromId: 1, toId: 1, skillKey: 1 }, { unique: true });
skillEndorsementSchema.index({ toId: 1, skillKey: 1 });

// One daily-prompt answer per member per PKT day; streaks count these rows.
const challengeEntrySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  day: { type: String, required: true, maxlength: 10 },
  promptId: { type: Number, required: true },
  body: { type: String, required: true, maxlength: 1000 },
  postId: { type: Schema.Types.ObjectId, ref: "Post", default: null },
}, { timestamps: true });
challengeEntrySchema.index({ userId: 1, day: 1 }, { unique: true });

// Per-member retention preferences. Leaderboard is opt-in only (default off).
// Email digest: instant = no digest email; daily/weekly = summary email;
// off = no digest email. Instant matched-opportunity alerts are separate.
const retentionSettingsSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  leaderboardOptIn: { type: Boolean, default: false },
  emailDigest: { type: String, enum: ["instant", "daily", "weekly", "off"], default: "daily" },
  instantMatched: { type: Boolean, default: true },
  lastDigestAt: { type: Date, default: null },
}, { timestamps: true });

export const ProfileView = models.ProfileView || model("ProfileView", profileViewSchema);
export const SkillEndorsement = models.SkillEndorsement || model("SkillEndorsement", skillEndorsementSchema);
export const ChallengeEntry = models.ChallengeEntry || model("ChallengeEntry", challengeEntrySchema);
export const RetentionSettings = models.RetentionSettings || model("RetentionSettings", retentionSettingsSchema);

export async function getRetentionSettings(userId: string) {
  const row = await RetentionSettings.findOne({ userId }).lean() as Record<string, unknown> | null;
  // The profile page has a weekly matching-opportunities opt-in
  // (User.weeklyDigest); honour it until the member picks a digest here.
  let fallbackDigest = "daily";
  if (!row) {
    const { User } = await import("./models");
    const user = await User.findById(userId).select("weeklyDigest").lean() as Record<string, unknown> | null;
    if (user?.weeklyDigest === true) fallbackDigest = "weekly";
  }
  return {
    leaderboard_opt_in: row?.leaderboardOptIn === true,
    email_digest: (typeof row?.emailDigest === "string" ? row.emailDigest : fallbackDigest) as string,
    instant_matched: row?.instantMatched !== false,
    last_digest_at: row?.lastDigestAt ? new Date(row.lastDigestAt as string).toISOString() : null,
  };
}

export { mongoose };
