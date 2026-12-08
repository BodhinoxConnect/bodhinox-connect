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

/* ================================================================ design */

const C = {
  page: "#f2f2f5",
  card: "#ffffff",
  ink: "#1d1d1f",
  body: "#3a3a3c",
  muted: "#6e6e73",
  line: "#e5e5ea",
  panel: "#f7f7f9",
  brand: "#f07c1b", // Bodhinox orange, from the logo
  blue: "#0071e3",
};

type Tone = "brand" | "blue" | "green" | "amber" | "grey";
const TONES: Record<Tone, { bg: string; fg: string; bar: string }> = {
  brand: { bg: "#fff1e5", fg: "#b45309", bar: C.brand },
  blue: { bg: "#e8f2fd", fg: "#0058b0", bar: C.blue },
  green: { bg: "#e6f6ec", fg: "#1a7f37", bar: "#1f9d55" },
  amber: { bg: "#fff6dd", fg: "#946200", bar: "#e0a100" },
  grey: { bg: "#efeff2", fg: "#48484a", bar: "#8e8e93" },
};

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const LOGO = `${site.url}/brand/bodhinox-connect-light.png`;
const host = site.url.replace(/^https?:\/\//, "");

type Block = string;
type Doc = {
  /** Shown as the inbox preview line. */
  preheader: string;
  /** Small coloured label above the headline, e.g. "Interview invitation". */
  badge: string;
  tone: Tone;
  headline: string;
  blocks: Block[];
  /** Footer line under the card. Defaults to the candidate-facing one. */
  footer?: string;
};

const esc = escapeHtml;

/** Plain paragraph. Text is escaped here. */
const para = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${C.body}">${esc(t)}</p>`;
/** Paragraph whose caller already escaped it (for <strong> etc.). */
const paraHtml = (h: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${C.body}">${h}</p>`;
const small = (t: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:${C.muted}">${esc(t)}</p>`;

/** Grey details card. A value starting with http becomes a link. */
function details(pairs: [string, string][], title?: string): Block {
  const rowsHtml = pairs
    .map(([k, v], i) => {
      const val = /^https?:\/\//.test(v) ? `<a href="${esc(v)}" style="color:${C.blue};text-decoration:none;word-break:break-all">${esc(v)}</a>` : esc(v);
      const border = i === pairs.length - 1 ? "" : `border-bottom:1px solid ${C.line};`;
      return `<tr><td style="${border}padding:12px 0">
<div style="font-size:12px;line-height:1.4;color:${C.muted};margin:0 0 3px">${esc(k)}</div>
<div style="font-size:15px;line-height:1.45;color:${C.ink};font-weight:600">${val}</div></td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 24px;background:${C.panel};border:1px solid ${C.line};border-radius:12px">
<tr><td class="em-pad-s" style="padding:6px 20px">${title ? `<div style="padding:14px 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.muted};font-weight:600">${esc(title)}</div>` : ""}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rowsHtml}</table></td></tr></table>`;
}

/** One or two buttons side by side. The first is filled. */
function buttons(list: { href: string; label: string }[]): Block {
  const cells = list
    .map((b, i) => {
      const filled = i === 0;
      const style = filled
        ? `background:${C.ink};color:#ffffff;border:1px solid ${C.ink}`
        : `background:#ffffff;color:${C.ink};border:1px solid #c7c7cc`;
      return `<td style="padding:0 10px 10px 0"><a href="${esc(b.href)}" style="${style};display:inline-block;padding:12px 22px;border-radius:999px;font-size:15px;font-weight:600;text-decoration:none;white-space:nowrap">${esc(b.label)}</a></td>`;
    })
    .join("");
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:4px 0 18px"><tr>${cells}</tr></table>`;
}

/** Numbered "what happens next" list. */
function steps(title: string, items: string[]): Block {
  const li = items
    .map(
      (t, i) => `<tr>
<td valign="top" style="padding:0 12px 12px 0"><div style="width:24px;height:24px;border-radius:12px;background:${C.panel};border:1px solid ${C.line};text-align:center;line-height:24px;font-size:12px;font-weight:600;color:${C.ink}">${i + 1}</div></td>
<td valign="top" style="padding:2px 0 12px;font-size:15px;line-height:1.5;color:${C.body}">${esc(t)}</td></tr>`,
    )
    .join("");
  return `<div style="margin:8px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.muted};font-weight:600">${esc(title)}</div>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 14px">${li}</table>`;
}

const divider = `<div style="height:1px;background:${C.line};margin:8px 0 22px;line-height:1px;font-size:1px">&nbsp;</div>`;

function render(d: Doc): string {
  const t = TONES[d.tone];
  const footer =
    d.footer ??
    `You are receiving this because you applied for a role at ${site.name}. Questions? Just reply to this email, it reaches our hiring team at ${site.email}.`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<title>${esc(d.headline)}</title>
<style>@media only screen and (max-width:480px){.em-outer{padding:16px 6px!important}.em-card{padding:24px 20px 10px!important}.em-pad-s{padding:4px 16px!important}.em-h1{font-size:22px!important}}</style></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(d.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.page};font-family:${FONT}">
<tr><td align="center" class="em-outer" style="padding:32px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px">
  <tr><td style="padding:0 6px 18px"><a href="${esc(site.url)}" style="text-decoration:none"><img src="${esc(LOGO)}" width="139" height="44" alt="${esc(site.name)}" style="display:block;border:0;height:44px;width:139px"></a></td></tr>
  <tr><td style="background:${C.card};border-radius:18px;border:1px solid ${C.line};overflow:hidden">
    <div style="height:5px;background:${t.bar};line-height:5px;font-size:5px;border-radius:18px 18px 0 0">&nbsp;</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td class="em-card" style="padding:30px 32px 14px">
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${t.bg};color:${t.fg};font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${esc(d.badge)}</span>
      <h1 class="em-h1" style="margin:16px 0 18px;font-size:26px;line-height:1.25;color:${C.ink};font-weight:700;letter-spacing:-.01em">${esc(d.headline)}</h1>
      ${d.blocks.join("\n")}
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:22px 10px 0;font-size:12px;line-height:1.6;color:${C.muted};text-align:center">
    ${esc(footer)}<br>
    <a href="${esc(site.url)}" style="color:${C.muted};text-decoration:underline">${esc(host)}</a> &nbsp;·&nbsp; <a href="${esc(site.url)}/careers" style="color:${C.muted};text-decoration:underline">Careers</a>
    <br><span style="color:#a1a1a6">© ${new Date().getFullYear()} ${esc(site.name)}</span>
  </td></tr>
</table></td></tr></table></body></html>`;
}

/** Plain-text twin of a mail, for clients that block HTML. */
function plain(lines: (string | false | null | undefined)[]): string {
  return lines.filter((l) => l !== false && l !== null && l !== undefined).join("\n");
}

const firstName = (n: string) => n.trim().split(/\s+/)[0];
const signoff = `<p style="margin:6px 0 4px;font-size:16px;line-height:1.6;color:${C.body}">Warm regards,<br><strong style="color:${C.ink}">The ${esc(site.name)} hiring team</strong></p>`;
const signoffText = `Warm regards,\nThe ${site.name} hiring team`;

/* ============================================================ candidates */

type Candidate = { name: string; email: string; refCode: string; jobTitle: string };

/** To the candidate, right after they apply. */
export function applicationReceivedEmail(a: { applicationId: string; name: string; email: string; refCode: string; jobTitle: string; jobCode: string }): Mail {
  const subject = `Application received: ${a.jobTitle}`;
  const next = [
    "Our hiring team reviews your application and resume.",
    "If your profile is a good match, we email you to set up an interview.",
    "Either way, we will let you know the outcome by email.",
  ];
  return {
    to: [a.email],
    subject,
    idempotencyKey: `applied-${a.applicationId}`, // ids are never reused; reference numbers can be
    html: render({
      preheader: `Thanks for applying for ${a.jobTitle}. Your reference is ${a.refCode}.`,
      badge: "Application received",
      tone: "brand",
      headline: `Thanks for applying, ${firstName(a.name)}`,
      blocks: [
        paraHtml(`We have received your application for <strong style="color:${C.ink}">${esc(a.jobTitle)}</strong> at ${esc(site.name)}. Your resume is safely with our hiring team.`),
        details([
          ["Role", a.jobTitle],
          ["Job ID", a.jobCode],
          ["Reference", a.refCode],
        ]),
        steps("What happens next", next),
        divider,
        small(`Keep your reference ${a.refCode} handy. It helps us find your application quickly if you write to us.`),
        signoff,
      ],
    }),
    text: plain([
      `Hi ${firstName(a.name)},`,
      "",
      `Thanks for applying for ${a.jobTitle} at ${site.name}. Your resume is safely with our hiring team.`,
      "",
      `Role: ${a.jobTitle}`,
      `Job ID: ${a.jobCode}`,
      `Reference: ${a.refCode}`,
      "",
      "What happens next:",
      ...next.map((s, i) => `${i + 1}. ${s}`),
      "",
      signoffText,
    ]),
  };
}

type StatusCopy = { subject: string; badge: string; tone: Tone; headline: string; preheader: string; paras: string[]; next?: string[]; careersButton?: boolean };

function statusCopy(c: Candidate, to: string): StatusCopy | null {
  const role = c.jobTitle;
  const name = firstName(c.name);
  switch (to) {
    case "shortlisted":
      return {
        subject: `You're shortlisted for ${role}`,
        badge: "Shortlisted",
        tone: "blue",
        headline: `Good news, ${name}. You're shortlisted.`,
        preheader: `Your application for ${role} has moved to the next stage.`,
        paras: [`Your application for ${role} at ${site.name} stood out, and we would like to take it forward.`],
        next: ["We pick an interview slot with our team.", "You get an email invitation with the date, time and joining details."],
      };
    case "qualified":
      return {
        subject: `You've cleared the interviews for ${role}`,
        badge: "Interviews cleared",
        tone: "green",
        headline: `Congratulations, ${name}!`,
        preheader: `You have cleared the interview process for ${role}.`,
        paras: [
          `You have successfully cleared the interview process for ${role} at ${site.name}. Our team was impressed with you.`,
        ],
        next: ["We finalise the details on our side.", "Our team contacts you shortly with the next steps."],
      };
    case "hired":
      return {
        subject: `Welcome to ${site.name}, ${name}!`,
        badge: "Offer",
        tone: "green",
        headline: `Welcome aboard, ${name}!`,
        preheader: `You have been selected for ${role} at ${site.name}.`,
        paras: [`We are delighted to let you know that you have been selected for ${role} at ${site.name}. We cannot wait to work with you.`],
        next: ["You receive your offer details from our team.", "We share joining information and your first-day plan."],
      };
    case "on_hold":
      return {
        subject: `Your application for ${role} is on hold`,
        badge: "On hold",
        tone: "amber",
        headline: "Your application is on hold",
        preheader: `A short update on your application for ${role}.`,
        paras: [
          `We wanted to keep you informed: your application for ${role} at ${site.name} is on hold for now.`,
          "This is not a rejection. Your application stays active and we will write to you as soon as we can move forward.",
        ],
      };
    case "rejected":
      return {
        subject: `Your application for ${role} at ${site.name}`,
        badge: "Application update",
        tone: "grey",
        headline: `Thank you, ${name}`,
        preheader: `An update on your application for ${role}.`,
        paras: [
          `Thank you for your interest in ${role} at ${site.name}, and for the time you put into your application.`,
          "We received many strong applications, and after careful review we have decided not to move forward with yours for this role.",
          "This was not an easy decision. We would be glad to see your application for future openings that match your skills.",
        ],
        careersButton: true,
      };
    default:
      return null;
  }
}

/** Candidate email for a status change. Returns null for statuses that send nothing. */
export function statusEmail(c: Candidate, to: string): Mail | null {
  const s = statusCopy(c, to);
  if (!s) return null;
  const facts: [string, string][] = [
    ["Role", c.jobTitle],
    ["Reference", c.refCode],
  ];
  return {
    to: [c.email],
    subject: s.subject,
    html: render({
      preheader: s.preheader,
      badge: s.badge,
      tone: s.tone,
      headline: s.headline,
      blocks: [
        ...s.paras.map(para),
        details(facts),
        ...(s.next ? [steps("What happens next", s.next)] : []),
        ...(s.careersButton ? [buttons([{ href: `${site.url}/careers`, label: "See open roles" }])] : []),
        signoff,
      ],
    }),
    text: plain([
      `Hi ${firstName(c.name)},`,
      "",
      ...s.paras.flatMap((t) => [t, ""]),
      ...facts.map(([k, v]) => `${k}: ${v}`),
      "",
      ...(s.next ? ["What happens next:", ...s.next.map((t, i) => `${i + 1}. ${t}`), ""] : []),
      s.careersButton && `Open roles: ${site.url}/careers\n`,
      signoffText,
    ]),
  };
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

const IST_DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const IST_TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const when = (d: Date) => `${IST_DATE.format(d)}, ${IST_TIME.format(d).toUpperCase()} IST`;

/** "Add to Google Calendar" link. Times in UTC (YYYYMMDDTHHMMSSZ). */
function calendarLink(c: Candidate, i: InterviewMailInput): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(i.at.getTime() + i.durationMin * 60_000);
  const where = i.meetingLink || i.location || "";
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: `Interview: ${c.jobTitle} (${site.name})`,
    dates: `${fmt(i.at)}/${fmt(end)}`,
    details: `Round ${i.round} interview with ${i.interviewer}. Reference ${c.refCode}.${i.meetingLink ? `\nJoin: ${i.meetingLink}` : ""}`,
    location: where,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Interview invite, change or cancellation. */
export function interviewEmail(c: Candidate, i: InterviewMailInput, kind: "scheduled" | "updated" | "cancelled"): Mail {
  const name = firstName(c.name);
  const facts: [string, string][] = [
    ["When", when(i.at)],
    ["Duration", `${i.durationMin} minutes`],
    ["Format", i.mode],
  ];
  if (i.meetingLink) facts.push(["Join link", i.meetingLink]);
  if (i.location) facts.push(["Address", i.location]);
  facts.push(["Interviewer", i.interviewer], ["Role", c.jobTitle], ["Reference", c.refCode]);

  if (kind === "cancelled") {
    const subject = `Interview cancelled: ${c.jobTitle}`;
    const paras = [
      `Your round ${i.round} interview for ${c.jobTitle}, planned for ${when(i.at)}, has been cancelled.`,
      "We are sorry for any inconvenience. If we set up a new time, you will get a fresh invitation by email.",
    ];
    return {
      to: [c.email],
      subject,
      html: render({
        preheader: `Your interview on ${IST_DATE.format(i.at)} has been cancelled.`,
        badge: "Interview cancelled",
        tone: "grey",
        headline: `Your interview is cancelled`,
        blocks: [paraHtml(`Hi ${esc(name)},`), ...paras.map(para), details([["Was planned for", when(i.at)], ["Role", c.jobTitle], ["Reference", c.refCode]]), signoff],
      }),
      text: plain([`Hi ${name},`, "", ...paras.flatMap((t) => [t, ""]), `Role: ${c.jobTitle}`, `Reference: ${c.refCode}`, "", signoffText]),
    };
  }

  const scheduled = kind === "scheduled";
  const subject = scheduled ? `Interview invitation: ${c.jobTitle} on ${IST_DATE.format(i.at)}` : `Interview updated: ${c.jobTitle} on ${IST_DATE.format(i.at)}`;
  const lead = scheduled
    ? `We enjoyed reading your application and would like to meet you. Here are the details for your round ${i.round} interview for ${c.jobTitle}.`
    : `The details of your round ${i.round} interview for ${c.jobTitle} have changed. Please use the updated details below.`;
  const tips = i.meetingLink
    ? ["Join from a quiet place with a stable internet connection.", "Keep a copy of your resume handy.", "Join a couple of minutes early to check your audio and camera."]
    : i.location
      ? ["Plan to arrive 10 minutes early.", "Bring a copy of your resume and a photo ID."]
      : ["Keep your phone nearby and charged at the scheduled time.", "Keep a copy of your resume handy."];
  const btns = [
    ...(i.meetingLink ? [{ href: i.meetingLink, label: "Join interview" }] : []),
    { href: calendarLink(c, i), label: "Add to Google Calendar" },
  ];
  return {
    to: [c.email],
    subject,
    html: render({
      preheader: `${when(i.at)} · ${i.mode} · ${i.durationMin} min`,
      badge: scheduled ? `Interview · Round ${i.round}` : `Interview updated · Round ${i.round}`,
      tone: scheduled ? "blue" : "amber",
      headline: scheduled ? `Let's talk, ${name}` : "Your interview details changed",
      blocks: [
        para(lead),
        details(facts, "Interview details"),
        buttons(btns),
        steps("Before your interview", tips),
        divider,
        small("Can't make this time? Reply to this email with a few times that suit you and we will try to reschedule."),
        signoff,
      ],
    }),
    text: plain([
      `Hi ${name},`,
      "",
      lead,
      "",
      ...facts.map(([k, v]) => `${k}: ${v}`),
      "",
      `Add to Google Calendar: ${calendarLink(c, i)}`,
      "",
      "Before your interview:",
      ...tips.map((t, n) => `${n + 1}. ${t}`),
      "",
      "Can't make this time? Reply to this email with a few times that suit you.",
      "",
      signoffText,
    ]),
  };
}

/* ================================================================= team */

/** To the hiring team. Holds no contact details: they are in the panel, behind sign-in. */
export function newApplicationAlertEmail(a: { applicationId: string; refCode: string; jobTitle: string; jobCode: string; experienceYears: number; location: string }): Mail {
  const url = `${site.url}/bodhidesk/applications/${a.applicationId}`;
  const subject = `New application: ${a.jobTitle} (${a.refCode})`;
  const facts: [string, string][] = [
    ["Role", `${a.jobTitle} (${a.jobCode})`],
    ["Reference", a.refCode],
    ["Experience", `${a.experienceYears} ${a.experienceYears === 1 ? "year" : "years"}`],
    ["Lives in", a.location],
  ];
  return {
    to: HIRING_TO,
    subject,
    idempotencyKey: `alert-${a.applicationId}`,
    html: render({
      preheader: `${a.refCode} · ${a.experienceYears} yrs · ${a.location}`,
      badge: "New application",
      tone: "brand",
      headline: `New application for ${a.jobTitle}`,
      blocks: [details(facts), buttons([{ href: url, label: "Review in Bodhidesk" }]), small("The candidate's contact details and resume are only in the hiring panel, behind sign-in.")],
      footer: `Sent to the ${site.name} hiring team. Change who gets these with HIRING_NOTIFY_TO.`,
    }),
    text: plain([`New application for ${a.jobTitle}.`, "", ...facts.map(([k, v]) => `${k}: ${v}`), "", `Review in Bodhidesk: ${url}`]),
  };
}

/** To a new or existing admin: one-time link to set a password. */
export function adminLinkEmail(a: { name: string; email: string; link: string; purpose: "invite" | "reset"; byName: string }): Mail {
  const invite = a.purpose === "invite";
  const subject = invite ? `You've been added to the ${site.name} hiring panel` : `Reset your ${site.name} hiring panel password`;
  const lead = invite
    ? `${a.byName} added you to Bodhidesk, the ${site.name} hiring panel. Choose a password to get started.`
    : `${a.byName} sent you a link to choose a new password for Bodhidesk, the ${site.name} hiring panel.`;
  return {
    to: [a.email],
    subject,
    html: render({
      preheader: invite ? "Set your password to start using Bodhidesk." : "Choose a new password for Bodhidesk.",
      badge: invite ? "Team invite" : "Password reset",
      tone: invite ? "brand" : "amber",
      headline: invite ? `Welcome to Bodhidesk, ${firstName(a.name)}` : "Choose a new password",
      blocks: [
        para(lead),
        buttons([{ href: a.link, label: invite ? "Set your password" : "Choose a new password" }]),
        small("This link works once and expires in 48 hours. If you did not expect this email, you can ignore it."),
      ],
      footer: `Sent by the ${site.name} hiring panel.`,
    }),
    text: plain([`Hi ${firstName(a.name)},`, "", lead, "", a.link, "", "This link works once and expires in 48 hours. If you did not expect this email, ignore it."]),
  };
}

/** To contact@, from the website contact form. */
export function contactEnquiryEmail(d: { name: string; email: string; phone: string; company: string; teamSize: string; message: string }): Mail {
  const facts: [string, string][] = [
    ["Name", d.name],
    ["Email", d.email],
    ["Phone", d.phone || "—"],
    ["Company", d.company || "—"],
    ["Team size", d.teamSize || "—"],
  ];
  return {
    to: [site.email],
    replyTo: d.email,
    subject: `Website enquiry from ${d.name}${d.company ? ` (${d.company})` : ""}`,
    html: render({
      preheader: d.message.slice(0, 120),
      badge: "Website enquiry",
      tone: "brand",
      headline: `New enquiry from ${d.name}`,
      blocks: [
        details(facts),
        `<div style="margin:0 0 20px;padding:16px 18px;border-left:3px solid ${C.brand};background:${C.panel};border-radius:0 10px 10px 0;font-size:15px;line-height:1.6;color:${C.ink};white-space:pre-wrap">${esc(d.message)}</div>`,
        small(`Reply to this email to answer ${d.name} directly.`),
      ],
      footer: `Sent from the contact form on ${host}.`,
    }),
    text: plain(["New enquiry from the contact form.", "", ...facts.map(([k, v]) => `${k}: ${v}`), "", d.message, "", `Reply to this email to answer ${d.name} directly.`]),
  };
}
