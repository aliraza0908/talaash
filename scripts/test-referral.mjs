// Referral logic tests (pure rules mirrored from lib/referral.ts).
// Run: node scripts/test-referral.mjs
import assert from "node:assert";

const MILESTONES = [
  { verified: 1, badge: "Supporter", premiumDays: 0 },
  { verified: 3, badge: "Connector", premiumDays: 7 },
  { verified: 5, badge: "Ambassador", premiumDays: 14 },
  { verified: 10, badge: "Champion", premiumDays: 30 },
  { verified: 25, badge: "Campus Star", premiumDays: 60 },
];
const milestoneFor = (v) => MILESTONES.filter((m) => v >= m.verified).at(-1) || null;
const premiumDaysFor = (v) => MILESTONES.filter((m) => v >= m.verified).reduce((s, m) => s + m.premiumDays, 0);
const normalize = (raw) => String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
function flags(s) {
  const f = [];
  if (s.sameRollAsReferrer) f.push("same_roll_number");
  if (s.sameDeviceAsReferrer) f.push("same_device_as_referrer");
  if ((s.sharedDeviceCount || 0) >= 2) f.push("device_used_for_multiple_signups");
  if (s.sameIpAsReferrer && (s.sharedIpCount || 0) >= 3) f.push("many_signups_same_network");
  if (s.emailLocalMatchesReferrer) f.push("similar_email");
  return f;
}

assert.equal(milestoneFor(0), null);
assert.equal(milestoneFor(1).badge, "Supporter");
assert.equal(milestoneFor(4).badge, "Connector");
assert.equal(milestoneFor(25).badge, "Campus Star");
assert.equal(premiumDaysFor(0), 0);
assert.equal(premiumDaysFor(3), 7);
assert.equal(premiumDaysFor(10), 51);
assert.equal(normalize(" ali-123 "), "ALI123");
assert.deepEqual(flags({}), []);
assert.deepEqual(flags({ sameDeviceAsReferrer: true }), ["same_device_as_referrer"]);
assert.deepEqual(flags({ sharedDeviceCount: 1 }), []);
assert.deepEqual(flags({ sharedDeviceCount: 2 }), ["device_used_for_multiple_signups"]);
assert.deepEqual(flags({ sameIpAsReferrer: true, sharedIpCount: 2 }), []);
assert.deepEqual(flags({ sameRollAsReferrer: true, emailLocalMatchesReferrer: true }),
  ["same_roll_number", "similar_email"]);
console.log("referral logic tests: 14/14 pass");
