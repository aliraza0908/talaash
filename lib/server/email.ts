import { Resend } from "resend";
import { otpEmail, type EmailContent } from "./email-templates";

// Free email sending via Resend (free tier: 3,000 emails/month, 100/day).
// Needs RESEND_API_KEY + EMAIL_FROM on a verified domain (talaash.microx.tech
// DNS records in Resend). Without them, sending is skipped and reported —
// never silently pretend an email went out.
//
// Sender identity is always "Talaash <hello@talaash.microx.tech>" so every
// email lands with the same professional name in the inbox. Templates live
// in email-templates.ts; sendTemplated() is the normal path.
export async function sendEmail(to: string, subject: string, html: string, text?: string) {
  const apiKey = process.env.RESEND_API_KEY;
  // Guard: a missing EMAIL_FROM, or Resend's test sender
  // (onboarding@resend.dev — which only delivers to the account owner),
  // must never block OTP mail. talaash.microx.tech is Verified in Resend,
  // so fall back to the real sender. This also covers the period where
  // the Vercel env value cannot be edited (2FA).
  const configured = (process.env.EMAIL_FROM || "").trim();
  const from =
    !configured || configured.includes("resend.dev")
      ? "Talaash <hello@talaash.microx.tech>"
      : configured;
  if (!apiKey) return { sent: false, error: "Email is not configured (RESEND_API_KEY missing)." };
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to,
    subject,
    html,
    ...(text ? { text } : {}),
    replyTo: "hello@talaash.microx.tech",
  });
  return error ? { sent: false, error: error.message } : { sent: true };
}

/** Send a branded template from email-templates.ts. */
export async function sendTemplated(to: string, content: EmailContent) {
  return sendEmail(to, content.subject, content.html, content.text);
}

export async function sendOtpEmail(
  to: string,
  code: string,
  purpose: "signup" | "login" | "reset" | "delete" = "signup",
) {
  return sendTemplated(to, otpEmail(code, purpose));
}
