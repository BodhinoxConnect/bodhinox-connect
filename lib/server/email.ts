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

/* ------------------------------------------------- candidate follow-ups */

type Candidate = { name: string; email: string; refCode: string; jobTitle: string };

const firstName = (n: string) => n.trim().split(/\s+/)[0];
const signoff = `Thanks,<br>The ${escapeHtml(site.name)} hiring team`;
const signoffText = `Thanks,\nThe ${site.name} hiring team`;

/** Builds a candidate email from paragraphs (plain text, escaped here) and optional detail rows. */
function candidateMail(c: Candidate, subject: string, paras: string[], details?: [string, string][], after?: string[]): Mail {
  const all = [...(details ?? []), ["Reference", c.refCode] as [string, string]];
  return {
    to: [c.email],
    subject,
    html: layout(
      subject,
      p(`Hi ${escapeHtml(firstName(c.name))},`) +
        paras.map((t) => p(escapeHtml(t))).join("") +
        rows(all) +
        (after ?? []).map((t) => p(escapeHtml(t))).join("") +
        p(signoff),
    ),
    text: [
      `Hi ${firstName(c.name)},`,
      "",
      ...paras.flatMap((t) => [t, ""]),
      ...all.map(([k, v]) => `${k}: ${v}`),
      "",
      ...(after ?? []).flatMap((t) => [t, ""]),
      signoffText,
    ].join("\n"),
  };
}

/** Candidate emails for status changes. Returns null for statuses that send nothing. */
export function statusEmail(c: Candidate, to: string): Mail | null {
  const role = c.jobTitle;
  switch (to) {
    case "shortlisted":
      return candidateMail(c, `You've been shortlisted for ${role}`, [
        `Good news: your application for ${role} at ${site.name} has been shortlisted.`,
        "Our team will contact you soon about the next step, usually an interview.",
      ]);
    case "qualified":
      return candidateMail(c, `Update on your application for ${role}`, [
        `Congratulations, you have cleared the interview process for ${role} at ${site.name}.`,
        "Our team will be in touch shortly with the next steps.",
      ]);
    case "hired":
      return candidateMail(c, `Welcome to ${site.name}`, [
        `We are delighted to confirm that you have been selected for ${role} at ${site.name}.`,
        "Our team will contact you with your offer details and joining information.",
      ]);
    case "on_hold":
      return candidateMail(c, `Update on your application for ${role}`, [
        `Your application for ${role} at ${site.name} is currently on hold.`,
        "This is not a rejection. We will get back to you as soon as we can move forward.",
      ]);
    case "rejected":
      return candidateMail(c, `Update on your application for ${role}`, [
        `Thank you for your interest in ${role} at ${site.name} and for the time you spent on your application.`,
        "After careful review, we have decided not to move forward with your application for this role.",
        "We will keep your details on file and encourage you to apply for future openings that match your profile.",
      ]);
    default:
      return null;
  }
}

export type InterviewMailInput = {
  round: number;
  at: Date;
  durationMin: number;
  mode: string; // label, e.g. "Video call"
  meetingLink: string | null;
  location: string | null;
  interviewer: string;
};

const IST = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function interviewRows(i: InterviewMailInput): [string, string][] {
  const r: [string, string][] = [
    ["When", `${IST.format(i.at)} IST`],
    ["Duration", `${i.durationMin} minutes`],
    ["Format", i.mode],
  ];
  if (i.meetingLink) r.push(["Meeting link", i.meetingLink]);
  if (i.location) r.push(["Location", i.location]);
  r.push(["With", i.interviewer]);
  return r;
}

/** Interview invite, change or cancellation. */
export function interviewEmail(c: Candidate, i: InterviewMailInput, kind: "scheduled" | "updated" | "cancelled"): Mail {
  const what = `Round ${i.round} interview for ${c.jobTitle}`;
  if (kind === "cancelled")
    return candidateMail(c, `${what} cancelled`, [
      `Your ${what.toLowerCase()} at ${site.name}, planned for ${IST.format(i.at)} IST, has been cancelled.`,
      "We will contact you if we schedule a new time.",
    ]);
  const scheduled = kind === "scheduled";
  return candidateMail(
    c,
    scheduled ? `Interview invitation: ${what}` : `Interview updated: ${what}`,
    [
      scheduled
        ? `We would like to invite you to a round ${i.round} interview for ${c.jobTitle} at ${site.name}.`
        : `The details of your round ${i.round} interview for ${c.jobTitle} have changed. Here are the latest details.`,
    ],
    interviewRows(i),
    ["If this time does not work for you, reply to this email and we will try to find another slot."],
  );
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
