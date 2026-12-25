// Referral rules shared by web UI, API and tests. Rewards are badges and
// Premium days only — never a cash promise.

export const REFERRAL_MILESTONES = [
  { verified: 1, badge: "Supporter", premiumDays: 0 },
  { verified: 3, badge: "Connector", premiumDays: 7 },
  { verified: 5, badge: "Ambassador", premiumDays: 14 },
  { verified: 10, badge: "Champion", premiumDays: 30 },
  { verified: 25, badge: "Campus Star", premiumDays: 60 },
] as const;

export function normalizeReferralCode(raw: unknown): string {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

export function isReferralCode(raw: unknown): boolean {
  return /^[A-Z0-9]{6,16}$/.test(normalizeReferralCode(raw));
}

/** Highest milestone reached at a verified-referral count (or null). */
export function milestoneFor(verified: number) {
  let hit: (typeof REFERRAL_MILESTONES)[number] | null = null;
  for (const m of REFERRAL_MILESTONES) if (verified >= m.verified) hit = m;
  return hit;
}

export function nextMilestone(verified: number) {
  return REFERRAL_MILESTONES.find((m) => verified < m.verified) || null;
}

/** Total Premium days a verified count has earned across all milestones. */
export function premiumDaysFor(verified: number): number {
  return REFERRAL_MILESTONES.filter((m) => verified >= m.verified)
    .reduce((sum, m) => sum + m.premiumDays, 0);
}

export type ReferralSignals = {
  sameDeviceAsReferrer?: boolean;
  sameIpAsReferrer?: boolean;
  sharedDeviceCount?: number; // other referred accounts on same device
  sharedIpCount?: number;
  sameRollAsReferrer?: boolean;
  emailLocalMatchesReferrer?: boolean;
};

/** Anti-fake flags. Flagged referrals do not earn rewards until admin clears. */
export function referralFlags(s: ReferralSignals): string[] {
  const flags: string[] = [];
  if (s.sameRollAsReferrer) flags.push("same_roll_number");
  if (s.sameDeviceAsReferrer) flags.push("same_device_as_referrer");
  if ((s.sharedDeviceCount || 0) >= 2) flags.push("device_used_for_multiple_signups");
  if (s.sameIpAsReferrer && (s.sharedIpCount || 0) >= 3) flags.push("many_signups_same_network");
  if (s.emailLocalMatchesReferrer) flags.push("similar_email");
  return flags;
}
