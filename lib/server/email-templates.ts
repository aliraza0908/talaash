// Branded transactional email templates for Talaash.
//
// One layout for every email the platform sends — plum header with the
// Talaash wordmark, cream background, white card, sage-green CTA button,
// and a consistent footer — so OTP, welcome, approval, application,
// message, opportunity, follower and escrow mail all look like they came
// from the same professional product (the micro1-style setup Ali asked
// for). Every template returns { subject, html, text }: a clear subject,
// table-based HTML that survives Gmail/Outlook, and a plain-text twin for
// clients that block HTML (also better for spam filters).
//
// Rules: all user-supplied values are HTML-escaped here, links are built
// from NEXT_PUBLIC_SITE_URL, and no template invents data — callers pass
// only real names/titles/amounts from the database.

export type EmailContent = { subject: string; html: string; text: string };

const PLUM = "#3d2f45";
const CREAM = "#f6f3ee";
const GREEN = "#2f5d3a";
const GREEN_DARK = "#24482d";
const INK = "#29282d";
const MUTED = "#6b6672";
const BORDER = "#e3ddd0";

export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://talaash.microx.tech").replace(/\/$/, "");
}

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string),
  );
}

function firstName(name?: string | null) {
  const clean = String(name || "").trim();
  return clean ? clean.split(/\s+/)[0] : "";
}

type LayoutOpts = {
  preheader: string;
  heading: string;
  /** Already-escaped HTML paragraphs / blocks. */
  bodyHtml: string;
  ctaLabel?: string;
  ctaPath?: string;
  footnote?: string;
};

function layout(opts: LayoutOpts): string {
  const site = siteUrl();
  const cta = opts.ctaLabel && opts.ctaPath
    ? `<tr><td style="padding:6px 32px 4px">
         <a href="${site}${opts.ctaPath}" style="display:inline-block;background:${GREEN};color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:13px 30px;border-radius:999px">${escapeHtml(opts.ctaLabel)}</a>
       </td></tr>
       <tr><td style="padding:10px 32px 0;font-size:12px;color:${MUTED}">Button not working? Open this link: <a href="${site}${opts.ctaPath}" style="color:${GREEN_DARK}">${site}${opts.ctaPath}</a></td></tr>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:${CREAM}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid ${BORDER};border-radius:18px;overflow:hidden;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <tr><td style="background:${PLUM};padding:22px 32px">
    <span style="color:#ffffff;font-size:24px;font-weight:800;letter-spacing:.2px">Talaash</span>
    <span style="color:#c9bde0;font-size:13px;margin-left:10px">Scholarships, internships &amp; first jobs</span>
  </td></tr>
  <tr><td style="padding:28px 32px 6px">
    <h1 style="margin:0;font-size:22px;line-height:1.3;color:${PLUM}">${escapeHtml(opts.heading)}</h1>
  </td></tr>
  <tr><td style="padding:8px 32px 2px;font-size:15px;line-height:1.65;color:${INK}">${opts.bodyHtml}</td></tr>
  ${cta}
  ${opts.footnote ? `<tr><td style="padding:16px 32px 0;font-size:13px;line-height:1.6;color:${MUTED}">${opts.footnote}</td></tr>` : ""}
  <tr><td style="padding:26px 32px 24px">
    <div style="border-top:1px solid ${BORDER};padding-top:16px;font-size:12px;line-height:1.7;color:${MUTED}">
      <strong style="color:${PLUM}">Talaash</strong> — verified student talent and real opportunities in Pakistan.<br>
      <a href="${site}" style="color:${GREEN_DARK};text-decoration:none">talaash.microx.tech</a> ·
      <a href="${site}/opportunities" style="color:${GREEN_DARK};text-decoration:none">Opportunities</a> ·
      <a href="${site}/profile" style="color:${GREEN_DARK};text-decoration:none">Your profile</a><br>
      Never pay for an internship or scholarship. If anyone asks for money in Talaash's name, report it in the app.
    </div>
  </td></tr>
</table>
<div style="font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;color:#9b95a3;padding-top:14px">Sent by Talaash · hello@talaash.microx.tech</div>
</td></tr></table>
</body></html>`;
}

function p(html: string) {
  return `<p style="margin:0 0 14px">${html}</p>`;
}

function textVersion(lines: string[], ctaLabel?: string, ctaPath?: string) {
  const site = siteUrl();
  const parts = [...lines];
  if (ctaLabel && ctaPath) parts.push(`${ctaLabel}: ${site}${ctaPath}`);
  parts.push("—", "Talaash · Scholarships, internships & first jobs", site,
    "Never pay for an internship or scholarship.");
  return parts.join("\n\n");
}

function greeting(name?: string | null) {
  const first = firstName(name);
  return first ? `Hi ${escapeHtml(first)},` : "Hi there,";
}

// ---------------------------------------------------------------- OTP

export function otpEmail(code: string, purpose: "signup" | "login" | "reset" | "delete"): EmailContent {
  const reset = purpose === "reset";
  const deletion = purpose === "delete";
  const subject = `${code} is your Talaash ${deletion ? "account deletion" : reset ? "password reset" : "verification"} code`;
  const heading = deletion ? "Confirm permanent account deletion" : reset ? "Reset your Talaash password" : "Verify your Talaash account";
  // One selectable text block (not separate digit boxes) so the user can
  // long-press / double-click and copy the whole code in one go.
  const codeBlock = `<div style="margin:6px 0 8px;padding:18px 12px;border:2px solid ${BORDER};border-radius:12px;background:#fbf9f4;text-align:center;font-size:36px;font-weight:800;letter-spacing:8px;color:${PLUM};-webkit-user-select:all;user-select:all">${escapeHtml(code)}</div>` +
    p("Long-press (or double-click) the code to copy it, then paste it in Talaash.");
  const bodyHtml =
    p(deletion
      ? "Use this code to permanently delete your Talaash account and all of your data. This cannot be undone:"
      : reset
        ? "Use this code to set a new password for your Talaash account:"
        : "Welcome to Talaash. Use this code to verify your email and activate your account:") +
    codeBlock +
    p(`This code expires in <strong>10 minutes</strong>. ${deletion
      ? "If you did not request account deletion, ignore this email and change your password — your account will not be deleted."
      : reset
        ? "If you did not request a password reset, ignore this email — your password will not change."
        : "If you did not create a Talaash account, ignore this email."}`) +
    p("Never share this code with anyone. Talaash will never ask for it by phone or message.");
  return {
    subject,
    html: layout({ preheader: `${code} — your Talaash code expires in 10 minutes.`, heading, bodyHtml }),
    text: textVersion([heading, `Your 6-digit code is: ${code}`, "It expires in 10 minutes. Never share this code with anyone."]),
  };
}

// ------------------------------------------------------------- Welcome

export function welcomeEmail(name: string | null, role: string): EmailContent {
  const company = role === "Client";
  const subject = company ? "Welcome to Talaash — your company page is next" : "Welcome to Talaash — your profile is your CV";
  const steps = company
    ? ["Complete your company page (name, industry, city, logo).",
       "Talaash reviews new company pages before they can post — you will get an email when yours is approved.",
       "Then post internships, jobs and gigs, and search verified student talent by skill and city."]
    : ["Complete your profile — university, degree, semester, skills and projects. Your profile is your CV on Talaash.",
       "Follow companies you like so their new posts reach you first.",
       "Apply to scholarships, internships and gigs in one click, with your profile."];
  const bodyHtml =
    p(greeting(name)) +
    p(company
      ? "Your email is verified and your <strong>company account</strong> on Talaash is ready."
      : "Your email is verified and your <strong>student account</strong> on Talaash is ready.") +
    `<ol style="margin:0 0 14px;padding-left:20px">${steps.map((s) => `<li style="margin-bottom:8px">${escapeHtml(s)}</li>`).join("")}</ol>`;
  return {
    subject,
    html: layout({
      preheader: "Your Talaash account is verified. Here is what to do next.",
      heading: company ? "Welcome to Talaash" : "Welcome to Talaash",
      bodyHtml,
      ctaLabel: company ? "Complete your company page" : "Complete your profile",
      ctaPath: "/profile",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, "Your Talaash account is verified.", ...steps.map((s, i) => `${i + 1}. ${s}`)],
      company ? "Complete your company page" : "Complete your profile", "/profile"),
  };
}

// ------------------------------------------------- Approval / rejection

export function studentDecisionEmail(name: string | null, approved: boolean, reason?: string): EmailContent {
  if (approved) {
    const bodyHtml = p(greeting(name)) +
      p("Your student card is verified. Your Talaash account is <strong>fully active</strong> now — you can post, message, connect and apply to opportunities.") +
      p("Your profile now carries the verified-student badge, so companies can trust who you are.");
    return {
      subject: "Your Talaash student verification is approved",
      html: layout({ preheader: "Your student card is verified — your account is fully active.", heading: "Student verification approved", bodyHtml, ctaLabel: "Open Talaash", ctaPath: "/feed" }),
      text: textVersion([`Hi ${firstName(name) || "there"},`, "Your student card is verified. Your Talaash account is fully active now."], "Open Talaash", "/feed"),
    };
  }
  const bodyHtml = p(greeting(name)) +
    p("We could not approve your student card yet.") +
    (reason ? `<div style="background:#fdf3f3;border:1px solid #f0d5d5;border-radius:12px;padding:14px 16px;margin:0 0 14px"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : "") +
    p("You can still browse Talaash. Upload a clearer card photo from your profile and we will review it again.");
  return {
    subject: "Your Talaash student verification needs a clearer card",
    html: layout({ preheader: "Your student card could not be approved yet — here is why.", heading: "Student verification update", bodyHtml, ctaLabel: "Upload a clearer card", ctaPath: "/profile" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, "We could not approve your student card yet.", ...(reason ? [`Reason: ${reason}`] : []), "Upload a clearer card photo from your profile and we will review it again."], "Upload a clearer card", "/profile"),
  };
}

export function companyDecisionEmail(name: string | null, approved: boolean, reason?: string): EmailContent {
  if (approved) {
    const bodyHtml = p(greeting(name)) +
      p("Your company page on Talaash is <strong>approved</strong>. You can now post opportunities and gigs, and students who follow your page will be notified.") +
      p("You can also search verified student talent by skill and city, and message students directly.");
    return {
      subject: "Your Talaash company page is approved",
      html: layout({ preheader: "Your company page is approved — you can post opportunities now.", heading: "Company page approved", bodyHtml, ctaLabel: "Post an opportunity", ctaPath: "/opportunities" }),
      text: textVersion([`Hi ${firstName(name) || "there"},`, "Your company page on Talaash is approved. You can now post opportunities and gigs."], "Post an opportunity", "/opportunities"),
    };
  }
  const bodyHtml = p(greeting(name)) +
    p("We could not approve your company page yet.") +
    (reason ? `<div style="background:#fdf3f3;border:1px solid #f0d5d5;border-radius:12px;padding:14px 16px;margin:0 0 14px"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : "") +
    p("Update your company details on your profile and it will be reviewed again.");
  return {
    subject: "Your Talaash company page needs an update",
    html: layout({ preheader: "Your company page could not be approved yet — here is why.", heading: "Company page update", bodyHtml, ctaLabel: "Update company details", ctaPath: "/profile" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, "We could not approve your company page yet.", ...(reason ? [`Reason: ${reason}`] : [])], "Update company details", "/profile"),
  };
}

// ---------------------------------------------------------- Application

export function applicationReceivedEmail(ownerName: string | null, applicantName: string, title: string): EmailContent {
  const bodyHtml = p(greeting(ownerName)) +
    p(`<strong>${escapeHtml(applicantName)}</strong> applied to <strong>${escapeHtml(title)}</strong> with their Talaash profile.`) +
    p("Their profile is their CV — university, skills, projects and verification status are all on it. Open the applicants list to review and message them.");
  return {
    subject: `${applicantName} applied to "${title}" on Talaash`,
    html: layout({ preheader: `${applicantName} applied to ${title}.`, heading: "New application", bodyHtml, ctaLabel: "See applicants", ctaPath: "/profile#applications" }),
    text: textVersion([`Hi ${firstName(ownerName) || "there"},`, `${applicantName} applied to "${title}" with their Talaash profile.`], "See applicants", "/profile#applications"),
  };
}

export function applicationSentEmail(name: string | null, title: string): EmailContent {
  const bodyHtml = p(greeting(name)) +
    p(`Your application for <strong>${escapeHtml(title)}</strong> was sent with your Talaash profile as your CV.`) +
    p("We will notify you here and in the app when its status changes. Meanwhile, a complete profile with skills and projects gets noticed first.");
  return {
    subject: `Application sent: "${title}"`,
    html: layout({ preheader: `Your application for ${title} was sent.`, heading: "Application sent", bodyHtml, ctaLabel: "Track your applications", ctaPath: "/opportunities" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `Your application for "${title}" was sent with your Talaash profile as your CV.`], "Track your applications", "/opportunities"),
  };
}

export function applicationStatusEmail(name: string | null, title: string, status: string): EmailContent {
  const nice = status === "viewed" ? "viewed by the company" : status;
  const bodyHtml = p(greeting(name)) +
    p(`Your application for <strong>${escapeHtml(title)}</strong> is now <strong>${escapeHtml(nice)}</strong>.`) +
    p(status === "rejected"
      ? "Do not stop here — new opportunities matching your skills are posted on Talaash every week."
      : "Open Talaash to see the details and message the company if needed.");
  return {
    subject: `Your application for "${title}" is ${nice}`,
    html: layout({ preheader: `Application update: ${title} — ${nice}.`, heading: "Application update", bodyHtml, ctaLabel: "Open opportunities", ctaPath: "/opportunities" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `Your application for "${title}" is now ${nice}.`], "Open opportunities", "/opportunities"),
  };
}

// -------------------------------------------------------------- Message

export function messageEmail(name: string | null, senderName: string): EmailContent {
  const bodyHtml = p(greeting(name)) +
    p(`<strong>${escapeHtml(senderName)}</strong> sent you a message on Talaash.`) +
    p("Open your inbox to read it and reply. For your safety, keep the conversation inside Talaash until you trust the other person.");
  return {
    subject: `${senderName} sent you a message on Talaash`,
    html: layout({ preheader: `${senderName} messaged you on Talaash.`, heading: "New message", bodyHtml, ctaLabel: "Read the message", ctaPath: "/messages" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `${senderName} sent you a message on Talaash.`], "Read the message", "/messages"),
  };
}

// ------------------------------------------- Opportunity match / follower

export function opportunityMatchEmail(name: string | null, kindLabel: string, title: string, link: string, deadline?: Date | string | null): EmailContent {
  const deadlineText = deadline
    ? new Date(deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";
  const bodyHtml = p(greeting(name)) +
    p(`A new <strong>${escapeHtml(kindLabel)}</strong> matching your profile is live on Talaash:`) +
    `<div style="background:#fbf9f4;border:1px solid ${BORDER};border-radius:12px;padding:16px;margin:0 0 14px">
       <div style="font-size:17px;font-weight:700;color:${PLUM}">${escapeHtml(title)}</div>
       ${deadlineText ? `<div style="font-size:13px;color:${MUTED};margin-top:4px">Apply before ${escapeHtml(deadlineText)}</div>` : ""}
     </div>` +
    p("Check the eligibility, then apply in one click with your profile. Remember: internships and scholarships on Talaash are always free.");
  return {
    subject: `New ${kindLabel} matching you: ${title}`,
    html: layout({
      preheader: `${title} matches your skills on Talaash.`,
      heading: "A match for your skills",
      bodyHtml,
      ctaLabel: "View and apply",
      ctaPath: link.startsWith("/") ? link : "/opportunities",
      footnote: "You get these because your skills match. Change matched-opportunity alerts in your Talaash feed settings.",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `A new ${kindLabel} matching your profile is live: ${title}`, ...(deadlineText ? [`Apply before ${deadlineText}.`] : [])], "View and apply", link.startsWith("/") ? link : "/opportunities"),
  };
}

export function followerPostEmail(name: string | null, clientLabel: string, kind: string, title: string, link: string): EmailContent {
  const bodyHtml = p(greeting(name)) +
    p(`<strong>${escapeHtml(clientLabel)}</strong>, a company you follow on Talaash, published ${escapeHtml(kind)}:`) +
    (title ? `<div style="background:#fbf9f4;border:1px solid ${BORDER};border-radius:12px;padding:16px;margin:0 0 14px"><div style="font-size:17px;font-weight:700;color:${PLUM}">${escapeHtml(title)}</div></div>` : "") +
    p("You are hearing about it first because you follow them.");
  return {
    subject: `${clientLabel} published ${kind} on Talaash`,
    html: layout({
      preheader: `${clientLabel} published ${kind}${title ? `: ${title}` : ""}.`,
      heading: "New from a company you follow",
      bodyHtml,
      ctaLabel: "Open it on Talaash",
      ctaPath: link.startsWith("/") ? link : "/feed",
      footnote: "Too many updates? You can mute a company's posts from its page on Talaash.",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `${clientLabel} published ${kind}${title ? `: ${title}` : ""} on Talaash.`], "Open it on Talaash", link.startsWith("/") ? link : "/feed"),
  };
}

// --------------------------------------------------------------- Escrow

export function escrowEmail(name: string | null, heading: string, message: string, link: string): EmailContent {
  const bodyHtml = p(greeting(name)) + p(escapeHtml(message)) +
    p("Escrow on Talaash is manual and verified by our team — money is only released after the work is confirmed. Never pay outside Talaash for a gig you found here.");
  return {
    subject: `${heading} — Talaash escrow`,
    html: layout({ preheader: message, heading, bodyHtml, ctaLabel: "Open the gig", ctaPath: link.startsWith("/") ? link : "/explore" }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, message], "Open the gig", link.startsWith("/") ? link : "/explore"),
  };
}

// --------------------------------------------------------------- Digest

export function digestEmail(name: string | null, items: string[]): EmailContent {
  const bodyHtml = p(greeting(name)) +
    p(`Here is what happened on Talaash since your last digest — <strong>${items.length} update${items.length === 1 ? "" : "s"}</strong>:`) +
    `<ul style="margin:0 0 14px;padding-left:20px">${items.map((i) => `<li style="margin-bottom:8px">${escapeHtml(i)}</li>`).join("")}</ul>`;
  return {
    subject: `Your Talaash digest: ${items.length} update${items.length === 1 ? "" : "s"}`,
    html: layout({
      preheader: `${items.length} new update${items.length === 1 ? "" : "s"} on Talaash.`,
      heading: "Your Talaash digest",
      bodyHtml,
      ctaLabel: "Open Talaash",
      ctaPath: "/notifications",
      footnote: "Change digest frequency in your Talaash feed settings.",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, ...items.map((i) => `- ${i}`)], "Open Talaash", "/notifications"),
  };
}

export function weeklyOpportunitiesEmail(
  name: string | null,
  opps: { title: string; type: string; deadline: Date | string }[],
): EmailContent {
  const rows = opps.map((o) =>
    `<div style="border:1px solid ${BORDER};border-radius:12px;padding:14px 16px;margin:0 0 10px">
       <div style="font-size:15px;font-weight:700;color:${PLUM}">${escapeHtml(o.title)}</div>
       <div style="font-size:13px;color:${MUTED};margin-top:2px">${escapeHtml(o.type)} · apply before ${escapeHtml(new Date(o.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}</div>
     </div>`,
  ).join("");
  const bodyHtml = p(greeting(name)) +
    p("New opportunities on Talaash this week that fit your skills:") + rows +
    p("Apply with your profile — no separate CV file needed.");
  return {
    subject: "New matching opportunities on Talaash this week",
    html: layout({
      preheader: `${opps.length} new opportunit${opps.length === 1 ? "y" : "ies"} matching your skills.`,
      heading: "This week on Talaash",
      bodyHtml,
      ctaLabel: "Apply with your profile",
      ctaPath: "/opportunities",
      footnote: "You turned on weekly matching opportunities in your Talaash profile. Turn it off there anytime.",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, "New opportunities matching your skills:", ...opps.map((o) => `- ${o.title} (${o.type})`)], "Apply with your profile", "/opportunities"),
  };
}

// ------------------------------------------------------- Deadline reminder
export function deadlineReminderEmail(
  name: string | null, title: string, type: string, deadline: Date | string,
  windowDays: number, whatsappLink?: string | null,
): EmailContent {
  const when = new Date(deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const closes = windowDays === 1 ? "closes tomorrow — this is the last day to apply" : "closes in 2 days";
  const bodyHtml = p(greeting(name)) +
    p(`The <strong>${escapeHtml(type)}</strong> <strong>${escapeHtml(title)}</strong> ${closes} (deadline: ${escapeHtml(when)}).`) +
    p("You saved it or it matches your field and semester. Apply in one click with your Talaash profile — internships and scholarships on Talaash are always free.") +
    (whatsappLink ? p(`You asked for a WhatsApp reminder link: <a href="${escapeHtml(whatsappLink)}" style="color:${GREEN_DARK};font-weight:700">send this reminder to yourself on WhatsApp</a>.`) : "");
  return {
    subject: windowDays === 1 ? `Last day: "${title}" closes tomorrow` : `Closing in 2 days: "${title}"`,
    html: layout({
      preheader: `${title} ${closes}.`,
      heading: windowDays === 1 ? "Last day to apply" : "Deadline in 2 days",
      bodyHtml, ctaLabel: "Apply now", ctaPath: "/opportunities",
      footnote: "You get deadline reminders for opportunities you saved or that match your profile. Turn them off in Opportunities → Preferences &amp; alerts.",
    }),
    text: textVersion([`Hi ${firstName(name) || "there"},`, `"${title}" ${closes} (deadline: ${when}).`], "Apply now", "/opportunities"),
  };
}
