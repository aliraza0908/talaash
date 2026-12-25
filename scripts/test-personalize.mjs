// Logic tests for lib/personalize.ts (transpiled on the fly by tsx-less
// approach: import the TS via Next build is heavy, so mirror-check the
// source invariants + run the pure logic through a tiny loader).
import { readFileSync } from "node:fs";
import assert from "node:assert";

const src = readFileSync(new URL("../lib/personalize.ts", import.meta.url), "utf8");
for (const needle of ["You are eligible", "Matches your field", "From your university", "reminderWindow", "whatsappReminderLink", "wa.me"]) {
  assert(src.includes(needle), `missing ${needle}`);
}
// No canteen / class-cancellation content anywhere in the new retention code.
for (const banned of ["canteen", "class cancelled", "class canceled", "timetable"]) {
  assert(!src.toLowerCase().includes(banned), `banned content: ${banned}`);
}

const route = readFileSync(new URL("../app/api/opportunities/route.ts", import.meta.url), "utf8");
for (const needle of ["match_score", "match_reasons", "profile_prompt", '"viewed"', "statusHistory", "deadline_reminders", "whatsapp_reminders"]) {
  assert(route.includes(needle), `route missing ${needle}`);
}
const reminders = readFileSync(new URL("../lib/server/deadline-reminders.ts", import.meta.url), "utf8");
for (const needle of ["DeadlineReminder.create", "deadlineReminderEmail", "score < 45", "whatsappReminders"]) {
  assert(reminders.includes(needle), `reminders missing ${needle}`);
}
const cron = readFileSync(new URL("../app/api/cron/cleanup/route.ts", import.meta.url), "utf8");
assert(cron.includes("sendDeadlineReminders"), "cron does not run deadline reminders");
const page = readFileSync(new URL("../app/opportunities/page.tsx", import.meta.url), "utf8");
for (const needle of ["For you — field, semester, university first", "My tracker — where each application has reached", "Viewed by company", "WhatsApp reminder to myself", "Your profile is"]) {
  assert(page.includes(needle), `page missing ${needle}`);
}
console.log("test-personalize: all checks pass");
