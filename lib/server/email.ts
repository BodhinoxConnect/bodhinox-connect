import "server-only";
import { site } from "@/content/site";
import { escapeHtml } from "@/lib/careers/richtext";

/**
 * Website email through Resend (https://resend.com), sent from noreply@.
 * Replies go to contact@ (GoDaddy mailbox). Without RESEND_API_KEY nothing is
 * sent and nothing fails: callers always show their own on-screen result.
 * Never put a resume or anything secret in an email.
 */

const FROM = process.env.EMAIL_FROM || `${site.name} <noreply@bodhinoxconnect.in>`;
const REPLY_TO = site.email; // contact@bodhinoxconnect.in
/** Where new-application alerts go. Comma separated. */
const HIRING_TO = (process.env.HIRING_NOTIFY_TO || site.email)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const isEmailConfigured = () => Boolean(process.env.RESEND_API_KEY);

type Mail = { to: string[]; subject: string; html: string; text: string; replyTo?: string; idempotencyKey?: string };

/** Sends one email. Returns false (and logs, without addresses) on any failure. */
export async function sendEmail(m: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(m.idempotencyKey ? { "Idempotency-Key": m.idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: FROM, to: m.to, subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo ?? REPLY_TO }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[email] Resend refused", res.status, (await res.text().catch(() => "")).slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] send failed", err instanceof Error ? err.message : err);
    return false;
  }
}

/* --------------------------------------------------------------- layout */

/** A plain, readable email: works in Gmail, Outlook and dark mode. */
function layout(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e5e5ea" cellspacing="0" cellpadding="0">
<tr><td style="padding:28px 28px 8px;font-size:15px;font-weight:600">${escapeHtml(site.name)}</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:15px;line-height:1.55">${body}</td></tr>
</table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#6e6e73">${escapeHtml(site.name)} · ${escapeHtml(site.url.replace(/^https?:\/\//, ""))}<br>This email was sent automatically. Reply to it to reach our team at ${escapeHtml(site.email)}.</p>
</td></tr></table></body></html>`;
}

const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#0071e3;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:600">${escapeHtml(label)}</a></p>`;
const rows = (pairs: [string, string][]) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:4px 0 16px;font-size:14px">${pairs
    .map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#6e6e73;vertical-align:top">${escapeHtml(k)}</td><td style="padding:3px 0">${escapeHtml(v)}</td></tr>`)
    .join("")}</table>`;

/* ------------------------------------------------------------ templates */

/** To the candidate, right after they apply. */
export function applicationReceivedEmail(a: { name: string; email: string; refCode: string; jobTitle: string; jobCode: string }): Mail {
  const first = a.name.trim().split(/\s+/)[0];
  const subject = `We received your application for ${a.jobTitle}`;
  return {
    to: [a.email],
    subject,
    idempotencyKey: `applied-${a.refCode}`,
    html: layout(
      subject,
      p(`Hi ${escapeHtml(first)},`) +
        p(`Thank you for applying for <strong>${escapeHtml(a.jobTitle)}</strong> at ${escapeHtml(site.name)}. Your application and resume have reached our team.`) +
        rows([
          ["Reference", a.refCode],
          ["Role", `${a.jobTitle} (${a.jobCode})`],
        ]) +
        p("Someone from the team reads every application. If your profile matches the role, we will contact you about next steps.") +
        p(`If you have a question, reply to this email and mention your reference ${escapeHtml(a.refCode)}.`) +
        p(`Thanks,<br>The ${escapeHtml(site.name)} team`),
    ),
    text: [
      `Hi ${first},`,
      "",
      `Thank you for applying for ${a.jobTitle} at ${site.name}. Your application and resume have reached our team.`,
      "",
      `Reference: ${a.refCode}`,
      `Role: ${a.jobTitle} (${a.jobCode})`,
      "",
      "Someone from the team reads every application. If your profile matches the role, we will contact you about next steps.",
      `If you have a question, reply to this email and mention your reference ${a.refCode}.`,
      "",
      `Thanks,`,
      `The ${site.name} team`,
    ].join("\n"),
  };
}

/** To the hiring team. Holds no contact details: they are in the panel, behind sign-in. */
export function newApplicationAlertEmail(a: { applicationId: string; refCode: string; jobTitle: string; jobCode: string; experienceYears: number; location: string }): Mail {
  const url = `${site.url}/bodhidesk/applications/${a.applicationId}`;
  const subject = `New application: ${a.jobTitle} (${a.refCode})`;
  return {
    to: HIRING_TO,
    subject,
    idempotencyKey: `alert-${a.refCode}`,
    html: layout(
      subject,
      p(`A new application arrived for <strong>${escapeHtml(a.jobTitle)}</strong>.`) +
        rows([
          ["Reference", a.refCode],
          ["Job", a.jobCode],
          ["Experience", `${a.experienceYears} years`],
          ["Lives in", a.location],
        ]) +
        button(url, "Open in Bodhidesk") +
        p(`<span style="color:#6e6e73;font-size:13px">Candidate details and the resume are only in the hiring panel.</span>`),
    ),
    text: `A new application arrived for ${a.jobTitle}.\n\nReference: ${a.refCode}\nJob: ${a.jobCode}\nExperience: ${a.experienceYears} years\nLives in: ${a.location}\n\nOpen in Bodhidesk: ${url}`,
  };
}

/** To a new or existing admin: one-time link to set a password. */
export function adminLinkEmail(a: { name: string; email: string; link: string; purpose: "invite" | "reset"; byName: string }): Mail {
  const invite = a.purpose === "invite";
  const subject = invite ? `You have been added to the ${site.name} hiring panel` : `Reset your ${site.name} hiring panel password`;
  const lead = invite
    ? `${a.byName} added you to the ${site.name} hiring panel (Bodhidesk). Choose your password to get started.`
    : `${a.byName} sent you a link to set a new password for the ${site.name} hiring panel (Bodhidesk).`;
  return {
    to: [a.email],
    subject,
    html: layout(
      subject,
      p(`Hi ${escapeHtml(a.name.trim().split(/\s+/)[0])},`) +
        p(escapeHtml(lead)) +
        button(a.link, invite ? "Set your password" : "Choose a new password") +
        p(`<span style="color:#6e6e73;font-size:13px">The link works once and expires in 48 hours. If you did not expect this email, ignore it.</span>`),
    ),
    text: `Hi ${a.name.trim().split(/\s+/)[0]},\n\n${lead}\n\n${a.link}\n\nThe link works once and expires in 48 hours. If you did not expect this email, ignore it.`,
  };
}
