import { Resend } from "resend";

// Free email sending via Resend (free tier: 3,000 emails/month, 100/day).
// Needs RESEND_API_KEY + EMAIL_FROM on a verified domain (talaash.microx.tech
// DNS records in Resend). Without them, sending is skipped and reported —
// never silently pretend an email went out.
export async function sendEmail(to: string, subject: string, html: string) {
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
  const { error } = await resend.emails.send({ from, to, subject, html });
  return error ? { sent: false, error: error.message } : { sent: true };
}

export async function sendOtpEmail(
  to: string,
  code: string,
  purpose: "signup" | "login" | "reset" = "signup",
) {
  if (purpose === "reset") {
    return sendEmail(to, "Your Talaash password reset code",
      `<div style="font-family:sans-serif"><h2>Reset your Talaash password</h2><p>Your 6-digit password reset code is:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in 10 minutes. If you did not request a password reset, ignore this email — your password will not change.</p></div>`);
  }
  return sendEmail(to, "Your Talaash verification code",
    `<div style="font-family:sans-serif"><h2>Verify your Talaash account</h2><p>Your 6-digit verification code is:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in 10 minutes. If you did not create a Talaash account, ignore this email.</p></div>`);
}
