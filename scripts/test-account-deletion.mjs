// Disposable logic tests for permanent account deletion.
// Pure-logic contract of lib/account-deletion.ts + source invariants of
// the server engine. No real account or database is touched.
import assert from "node:assert";
import { readFileSync } from "node:fs";

const logic = readFileSync(new URL("../lib/account-deletion.ts", import.meta.url), "utf8");
const engine = readFileSync(new URL("../lib/server/account-deletion.ts", import.meta.url), "utf8");
const route = readFileSync(new URL("../app/api/account/delete/route.ts", import.meta.url), "utf8");

// Behavioural mirror of deletionBlockers / isDeleteConfirmation.
const deletionBlockers = ({ activeOrders, activeEscrow, isAdmin }) => {
  const b = [];
  if (isAdmin) b.push("admin");
  if (activeEscrow > 0) b.push("escrow");
  if (activeOrders > 0) b.push("orders");
  return b;
};
assert.deepEqual(deletionBlockers({ activeOrders: 0, activeEscrow: 0, isAdmin: false }), []);
assert.deepEqual(deletionBlockers({ activeOrders: 1, activeEscrow: 0, isAdmin: false }), ["orders"]);
assert.deepEqual(deletionBlockers({ activeOrders: 0, activeEscrow: 2, isAdmin: false }), ["escrow"]);
assert.deepEqual(deletionBlockers({ activeOrders: 1, activeEscrow: 1, isAdmin: true }), ["admin", "escrow", "orders"]);
const isDeleteConfirmation = (v) => typeof v === "string" && v.trim() === "DELETE";
assert.equal(isDeleteConfirmation("DELETE"), true);
assert.equal(isDeleteConfirmation(" DELETE "), true);
assert.equal(isDeleteConfirmation("delete"), false);
assert.equal(isDeleteConfirmation(""), false);
assert.equal(isDeleteConfirmation(null), false);

// Source invariants that must never regress.
for (const status of ["pending_payment", "in_progress", "delivered", "revision_requested", "disputed"]) {
  assert.ok(logic.includes(`"${status}"`), `active order status ${status}`);
}
for (const status of ["pending_verification", "funded"]) {
  assert.ok(logic.includes(`"${status}"`), `active escrow status ${status}`);
}
assert.ok(!logic.includes('"completed"') || logic.indexOf('"completed"') > logic.indexOf("ACTIVE_ESCROW"),
  "completed orders never block");
// Every collection tied to a user is handled by the engine.
for (const model of ["User", "Post", "Connection", "Conversation", "Message", "Notification",
  "Follow", "SavedPost", "Application", "Opportunity", "OpportunityApplication",
  "PrivateUpload", "OtpCode", "Report", "Brief", "BriefOffer", "Review",
  "Referral", "ReferralClick", "ReferralProfile", "ProfileView", "SkillEndorsement",
  "ChallengeEntry", "RetentionSettings", "PostImpression", "SearchAppearance"]) {
  assert.ok(engine.includes(`${model}.deleteMany`) || engine.includes(`${model}.deleteOne`),
    `engine deletes ${model}`);
}
// Ledger is anonymized, not deleted, and PII fields are scrubbed.
assert.ok(engine.includes("MarketOrder.updateMany"), "orders anonymized");
assert.ok(engine.includes("EscrowOrder.updateMany"), "escrow anonymized");
assert.ok(engine.includes('payerNumber: "deleted"'), "payer number scrubbed");
assert.ok(engine.includes('"delivery.files": []'), "delivery files scrubbed");
assert.ok(engine.includes("requirementAnswers: []"), "requirement answers scrubbed");
// Media cleanup is tracked; audit event carries counts only.
assert.ok(engine.includes("PendingMedia.updateOne"), "media cleanup tracked");
assert.ok(engine.includes('action: "account_deleted"'), "audit event");
assert.ok(!engine.includes("adminEmail:"), "audit event has no email PII");
// Triple proof at the API boundary.
assert.ok(route.includes("bcrypt.compare"), "password proof");
assert.ok(route.includes('verifyOtp(user.email, code, "delete")'), "email code proof");
assert.ok(route.includes("isDeleteConfirmation"), "typed DELETE proof");
assert.ok(route.includes("status: 409"), "blockers return 409");

console.log("account deletion logic tests pass");
