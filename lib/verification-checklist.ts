// Self-verification checklist: exactly what remains, in plain English.
// Pure logic shared by the /verification page and tests.
import { profileChecklist } from "./retention";

export type StepStatus = "done" | "pending" | "rejected" | "todo";
export type VerificationStep = {
  key: string; title: string; detail: string; status: StepStatus;
  actionLabel: string | null; actionHref: string | null;
};
export type VerificationProfile = {
  role?: string | null; email?: string | null; email_verified?: boolean;
  verification_badge?: string | null; institute_verified?: boolean;
  student_verification_status?: string | null; student_verification_method?: string | null;
  student_card_submitted?: boolean; student_card_rejection_reason?: string | null;
  roll_number?: string | null; company_status?: string | null;
  company_rejection_reason?: string | null; profile_complete?: boolean;
  [key: string]: unknown;
};

export function verificationSteps(p: VerificationProfile): VerificationStep[] {
  const steps: VerificationStep[] = [];
  steps.push(p.email_verified
    ? { key: "email", title: "Email verified", detail: `Your email ${p.email || ""} is confirmed.`.trim(), status: "done", actionLabel: null, actionHref: null }
    : { key: "email", title: "Verify your email", detail: "Enter the 6-digit code we emailed you. Use Resend code on the sign-in page if it did not arrive.", status: "todo", actionLabel: "Verify email", actionHref: "/auth" });

  if (p.role === "Student") {
    if (p.verification_badge) {
      steps.push({ key: "student", title: "Student verified", detail: p.verification_badge, status: "done", actionLabel: null, actionHref: null });
    } else if (p.student_verification_status === "pending") {
      steps.push({ key: "student", title: "Student card under review", detail: "Your card is with our team. You can browse Talaash meanwhile; posting, applying and messaging open after approval. Nothing else is needed from you for this step.", status: "pending", actionLabel: "Upload a clearer card", actionHref: "#student-card" });
    } else if (p.student_verification_status === "rejected") {
      steps.push({ key: "student", title: "Student card not approved", detail: p.student_card_rejection_reason || "Please upload a clear photo of the front of your student card again.", status: "rejected", actionLabel: "Upload card again", actionHref: "#student-card" });
    } else {
      steps.push({ key: "student", title: "Verify you are a student", detail: p.roll_number ? "Upload a clear photo of the front of your student card." : "First add your roll number on your profile, then upload a clear photo of the front of your student card.", status: "todo", actionLabel: p.roll_number ? "Upload student card" : "Add roll number", actionHref: p.roll_number ? "#student-card" : "/profile" });
    }
  }

  if (p.role === "Client") {
    if (p.company_status === "approved") steps.push({ key: "company", title: "Company approved", detail: "Your company page is approved. You can post opportunities and gigs.", status: "done", actionLabel: null, actionHref: null });
    else if (p.company_status === "rejected") steps.push({ key: "company", title: "Company not approved", detail: p.company_rejection_reason || "Complete your company page with real details, then contact support to ask for a new review.", status: "rejected", actionLabel: "Complete company page", actionHref: "/profile" });
    else steps.push({ key: "company", title: "Company approval pending", detail: "Our team is reviewing your company page. Complete every detail below so the review is faster; posting opens after approval.", status: "pending", actionLabel: "Complete company page", actionHref: "/profile" });
  }

  const missing = profileChecklist(p as never).filter((i) => !i.done);
  steps.push(missing.length === 0
    ? { key: "profile", title: "Profile complete", detail: "Your profile has everything companies and students need to trust you.", status: "done", actionLabel: null, actionHref: null }
    : { key: "profile", title: "Complete your profile", detail: `Still missing: ${missing.map((i) => i.label.replace(/^Add |^Write |^Choose |^Say /, "").toLowerCase()).join(", ")}.`, status: "todo", actionLabel: "Complete profile", actionHref: "/profile" });
  return steps;
}

export function verificationProgress(steps: VerificationStep[]) {
  const done = steps.filter((s) => s.status === "done").length;
  return { done, total: steps.length, percent: steps.length ? Math.round((done / steps.length) * 100) : 0, complete: steps.length > 0 && done === steps.length };
}
export const SUPPORT_EMAIL = "hello@talaash.microx.tech";
