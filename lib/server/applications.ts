import "server-only";
import type { ApplicationStatus, InterviewMode, InterviewOutcome, NoticePeriod } from "@/content/careers";
import { interviewModes, RETENTION_MONTHS } from "@/content/careers";
import { canMove, reasonRequired } from "@/lib/careers/transitions";
import type { Admin } from "./auth";
import { audit } from "./audit";
import { asSql, db, type Q } from "./db";
import { isUuid } from "./jobs";
import { interviewEmail, sendEmail, statusEmail, type InterviewMailInput } from "./email";
import { deleteObject } from "./storage";

/* ----------------------------------------------------------------- types */

export type ApplicationRow = {
  id: string;
  ref_code: string;
  status: ApplicationStatus;
  full_name: string;
  email: string;
  phone: string;
  experience_years: number;
  notice_period: NoticePeriod;
  created_at: Date;
  status_changed_at: Date;
  job_id: string;
  job_title: string;
  job_code: string;
  resume_id: string | null;
};

export type ApplicationDetail = ApplicationRow & {
  current_location: string;
  current_title: string | null;
  current_company: string | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  expected_salary: string | null;
  cover_note: string | null;
  consent_at: Date;
  consent_version: string;
  employment_type: string;
  resume: { id: string; original_name: string; file_type: "pdf" | "doc" | "docx"; size_bytes: number; uploaded_at: Date } | null;
  resume_deleted_at: Date | null;
};

export type Interview = {
  id: string;
  round_no: number;
  scheduled_at: Date;
  duration_min: number;
  mode: InterviewMode;
  meeting_link: string | null;
  location: string | null;
  interviewer: string;
  notes: string | null;
  outcome: InterviewOutcome;
};

export type Note = { id: string; body: string; created_at: Date; updated_at: Date; admin_id: string | null; admin_name: string | null };

export type TimelineEvent = {
  id: string;
  type: string;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus | null;
  detail: Record<string, unknown>;
  created_at: Date;
  actor_name: string | null;
};

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string; fieldErrors?: Record<string, string> };

/* --------------------------------------------------------------- submit */

export type NewApplication = {
  id: string;
  jobId: string;
  data: {
    full_name: string;
    email: string;
    phone: string;
    current_location: string;
    current_title: string | null;
    current_company: string | null;
    experience_years: number;
    notice_period: string;
    expected_salary: string | null;
    linkedin_url: string | null;
    portfolio_url: string | null;
    cover_note: string | null;
  };
  consentVersion: string;
  ipHash: string | null;
  userAgent: string | null;
  resume: { objectKey: string; originalName: string; fileType: string; contentType: string; size: number; sha256: string };
};

/** Inserts the application, its resume row and the "applied" event in one transaction. Returns the reference code. */
export async function insertApplication(a: NewApplication, after?: (tx: Q) => Promise<void>): Promise<string> {
  const sql = db();
  return sql.begin(async (tx) => {
    const [ref] = await tx`SELECT 'BXA-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('application_ref_seq')::text, 5, '0') AS code`;
    await tx`
      INSERT INTO applications ${tx({
        id: a.id,
        ref_code: ref.code,
        job_id: a.jobId,
        ...a.data,
        consent_at: new Date(),
        consent_version: a.consentVersion,
        ip_hash: a.ipHash,
        user_agent: a.userAgent,
      } as never)}`;
    await tx`
      INSERT INTO resumes (application_id, object_key, original_name, file_type, content_type, size_bytes, sha256)
      VALUES (${a.id}, ${a.resume.objectKey}, ${a.resume.originalName}, ${a.resume.fileType}, ${a.resume.contentType},
              ${a.resume.size}::int, ${a.resume.sha256})`;
    await tx`INSERT INTO application_events (application_id, type, to_status) VALUES (${a.id}, 'applied', 'new')`;
    if (after) await after(tx);
    return ref.code as string;
  });
}

export async function alreadyApplied(jobId: string, email: string): Promise<boolean> {
  const [row] = await db()`SELECT 1 FROM applications WHERE job_id = ${jobId} AND email = ${email}`;
  return Boolean(row);
}

/* ----------------------------------------------------------------- list */

export const PAGE_SIZE = 25;

export type ListFilter = {
  jobId?: string | null;
  statuses?: ApplicationStatus[];
  q?: string | null;
  from?: string | null;
  to?: string | null;
  sort?: "newest" | "oldest" | "name";
  page?: number;
  retentionDue?: boolean;
};

const ROW = (q: Q) => asSql(q)`
  a.id, a.ref_code, a.status, a.full_name, a.email::text AS email, a.phone, a.experience_years::float8 AS experience_years,
  a.notice_period, a.created_at, a.status_changed_at, a.job_id, j.title AS job_title, j.job_code, r.id AS resume_id`;

export async function listApplications(_admin: Admin, f: ListFilter): Promise<{ rows: ApplicationRow[]; total: number }> {
  const sql = db();
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const statuses = f.statuses && f.statuses.length ? f.statuses : null;
  const page = Math.max(1, f.page ?? 1);
  const order =
    f.sort === "oldest" ? sql`a.created_at ASC` : f.sort === "name" ? sql`a.full_name ASC, a.created_at DESC` : sql`a.created_at DESC`;
  const where = sql`
    WHERE (${f.jobId && isUuid(f.jobId) ? f.jobId : null}::uuid IS NULL OR a.job_id = ${f.jobId && isUuid(f.jobId) ? f.jobId : null}::uuid)
      AND (${statuses}::text[] IS NULL OR a.status = ANY(${statuses}::text[]))
      AND (${q}::text IS NULL OR a.full_name ILIKE ${q}::text OR a.email::text ILIKE ${q}::text
           OR a.phone ILIKE ${q}::text OR a.ref_code ILIKE ${q}::text)
      AND (${f.from ?? null}::date IS NULL OR a.created_at >= (${f.from ?? null}::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND (${f.to ?? null}::date IS NULL OR a.created_at < ((${f.to ?? null}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND (NOT ${Boolean(f.retentionDue)}::boolean OR (
            j.closed_at IS NOT NULL AND j.closed_at < now() - make_interval(months => ${RETENTION_MONTHS}::int)
            AND a.status <> 'hired'))`;
  const rows = await sql`
    SELECT ${ROW(sql)} FROM applications a JOIN jobs j ON j.id = a.job_id LEFT JOIN resumes r ON r.application_id = a.id
    ${where} ORDER BY ${order} LIMIT ${PAGE_SIZE}::int OFFSET ${(page - 1) * PAGE_SIZE}::int`;
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM applications a JOIN jobs j ON j.id = a.job_id ${where}`;
  return { rows: rows as unknown as ApplicationRow[], total: n };
}

export async function getApplication(_admin: Admin, id: string): Promise<ApplicationDetail | null> {
  if (!isUuid(id)) return null;
  const sql = db();
  const [row] = await sql`
    SELECT ${ROW(sql)}, a.current_location, a.current_title, a.current_company, a.linkedin_url, a.portfolio_url,
           a.expected_salary, a.cover_note, a.consent_at, a.consent_version, j.employment_type,
           r.original_name, r.file_type, r.size_bytes, r.uploaded_at,
           (SELECT max(e.created_at) FROM application_events e WHERE e.application_id = a.id AND e.type = 'resume_deleted') AS resume_deleted_at
    FROM applications a JOIN jobs j ON j.id = a.job_id LEFT JOIN resumes r ON r.application_id = a.id
    WHERE a.id = ${id}`;
  if (!row) return null;
  const { original_name, file_type, size_bytes, uploaded_at, ...rest } = row;
  return {
    ...(rest as unknown as ApplicationDetail),
    resume: row.resume_id ? { id: row.resume_id, original_name, file_type, size_bytes, uploaded_at } : null,
  };
}

export async function getInterviews(id: string): Promise<Interview[]> {
  return (await db()`
    SELECT id, round_no, scheduled_at, duration_min, mode, meeting_link, location, interviewer, notes, outcome
    FROM interviews WHERE application_id = ${id} ORDER BY round_no`) as unknown as Interview[];
}

export async function getNotes(id: string): Promise<Note[]> {
  return (await db()`
    SELECT n.id, n.body, n.created_at, n.updated_at, n.admin_id, ad.name AS admin_name
    FROM application_notes n LEFT JOIN admins ad ON ad.id = n.admin_id
    WHERE n.application_id = ${id} ORDER BY n.created_at DESC`) as unknown as Note[];
}

export async function getTimeline(id: string): Promise<TimelineEvent[]> {
  return (await db()`
    SELECT e.id::text AS id, e.type, e.from_status, e.to_status, e.detail, e.created_at, ad.name AS actor_name
    FROM application_events e LEFT JOIN admins ad ON ad.id = e.actor_admin_id
    WHERE e.application_id = ${id} ORDER BY e.created_at DESC, e.id DESC`) as unknown as TimelineEvent[];
}

/* --------------------------------------------------------------- status */

async function loadForUpdate(id: string) {
  if (!isUuid(id)) return null;
  const [row] = await db()`
    SELECT a.id, a.ref_code, a.status, j.job_code FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = ${id}`;
  return (row as { id: string; ref_code: string; status: ApplicationStatus; job_code: string }) ?? null;
}

export async function changeStatus(
  admin: Admin,
  id: string,
  expected: ApplicationStatus,
  to: ApplicationStatus,
  reason: string | null,
): Promise<ActionResult> {
  const app = await loadForUpdate(id);
  if (!app) return { ok: false, message: "This application no longer exists." };
  if (app.status !== expected) return { ok: false, message: "This candidate was updated by someone else. Reload the page." };
  if (!canMove(app.status, to, admin.role)) return { ok: false, message: "That status change is not allowed." };
  const why = reason?.trim() || null;
  if (why && why.length > 500) return { ok: false, message: "Keep the reason under 500 characters." };
  if (reasonRequired(app.status, to) && !why) return { ok: false, message: "Give a short reason for this change." };
  const sql = db();
  const updated = await sql.begin(async (tx) => {
    const res = await tx`
      UPDATE applications SET status = ${to}, status_changed_at = now() WHERE id = ${id} AND status = ${expected} RETURNING id`;
    if (res.length === 0) return false;
    await tx`
      INSERT INTO application_events (application_id, type, from_status, to_status, detail, actor_admin_id)
      VALUES (${id}, 'status_changed', ${expected}, ${to}, ${JSON.stringify(why ? { reason: why } : {})}::text::jsonb, ${admin.id})`;
    return true;
  });
  if (!updated) return { ok: false, message: "This candidate was updated by someone else. Reload the page." };
  await audit(admin, { action: "application.status", entityType: "application", entityId: id, entityLabel: app.ref_code, detail: { from: expected, to } });
  return { ok: true };
}

/* ----------------------------------------------------------- interviews */

export type InterviewInput = {
  scheduledAt: Date;
  durationMin: number;
  mode: InterviewMode;
  meetingLink: string | null;
  location: string | null;
  interviewer: string;
  notes: string | null;
};

export async function scheduleInterview(admin: Admin, id: string, i: InterviewInput): Promise<ActionResult> {
  const app = await loadForUpdate(id);
  if (!app) return { ok: false, message: "This application no longer exists." };
  const moveStatus = app.status !== "interview_scheduled";
  if (moveStatus && !canMove(app.status, "interview_scheduled", admin.role))
    return { ok: false, message: `A candidate who is ${app.status.replace("_", " ")} cannot be scheduled. Change the status first.` };
  const sql = db();
  const round = await sql.begin(async (tx) => {
    const [{ n }] = await tx`SELECT coalesce(max(round_no), 0)::int + 1 AS n FROM interviews WHERE application_id = ${id}`;
    const [row] = await tx`
      INSERT INTO interviews (application_id, round_no, scheduled_at, duration_min, mode, meeting_link, location, interviewer, notes, created_by)
      VALUES (${id}, ${n}::int, ${i.scheduledAt.toISOString()}::timestamptz, ${i.durationMin}::int, ${i.mode}, ${i.meetingLink}, ${i.location},
              ${i.interviewer}, ${i.notes}, ${admin.id})
      RETURNING id`;
    await tx`
      INSERT INTO application_events (application_id, type, detail, actor_admin_id)
      VALUES (${id}, 'interview_scheduled',
              ${JSON.stringify({ interview_id: row.id, round: n, at: i.scheduledAt.toISOString(), mode: i.mode, interviewer: i.interviewer })}::text::jsonb,
              ${admin.id})`;
    if (moveStatus) {
      await tx`UPDATE applications SET status = 'interview_scheduled', status_changed_at = now() WHERE id = ${id}`;
      await tx`
        INSERT INTO application_events (application_id, type, from_status, to_status, actor_admin_id)
        VALUES (${id}, 'status_changed', ${app.status}, 'interview_scheduled', ${admin.id})`;
    }
    return n as number;
  });
  await audit(admin, { action: "interview.schedule", entityType: "application", entityId: id, entityLabel: app.ref_code, detail: { round } });
  return { ok: true, message: `Round ${round} scheduled. Use Email invitation to send the candidate the details.` };
}

export async function updateInterview(admin: Admin, interviewId: string, i: InterviewInput): Promise<ActionResult> {
  if (!isUuid(interviewId)) return { ok: false, message: "Interview not found." };
  const sql = db();
  const [cur] = await sql`
    SELECT iv.application_id, iv.round_no, iv.scheduled_at, iv.outcome, a.ref_code
    FROM interviews iv JOIN applications a ON a.id = iv.application_id WHERE iv.id = ${interviewId}`;
  if (!cur) return { ok: false, message: "Interview not found." };
  if (cur.outcome !== "pending") return { ok: false, message: "Only a pending interview can be changed." };
  await sql.begin(async (tx) => {
    await tx`
      UPDATE interviews SET scheduled_at = ${i.scheduledAt.toISOString()}::timestamptz, duration_min = ${i.durationMin}::int, mode = ${i.mode},
        meeting_link = ${i.meetingLink}, location = ${i.location}, interviewer = ${i.interviewer}, notes = ${i.notes}
      WHERE id = ${interviewId}`;
    await tx`
      INSERT INTO application_events (application_id, type, detail, actor_admin_id)
      VALUES (${cur.application_id}, 'interview_updated',
              ${JSON.stringify({ interview_id: interviewId, round: cur.round_no, from: new Date(cur.scheduled_at).toISOString(), to: i.scheduledAt.toISOString() })}::text::jsonb,
              ${admin.id})`;
  });
  await audit(admin, { action: "interview.update", entityType: "application", entityId: cur.application_id, entityLabel: cur.ref_code, detail: { round: cur.round_no } });
  return { ok: true, message: "Interview updated. Use Email updated details to tell the candidate." };
}

export async function setInterviewOutcome(admin: Admin, interviewId: string, outcome: InterviewOutcome): Promise<ActionResult> {
  if (!isUuid(interviewId)) return { ok: false, message: "Interview not found." };
  const sql = db();
  const [cur] = await sql`
    SELECT iv.application_id, iv.round_no, iv.outcome, a.ref_code
    FROM interviews iv JOIN applications a ON a.id = iv.application_id WHERE iv.id = ${interviewId}`;
  if (!cur) return { ok: false, message: "Interview not found." };
  await sql.begin(async (tx) => {
    await tx`UPDATE interviews SET outcome = ${outcome} WHERE id = ${interviewId}`;
    await tx`
      INSERT INTO application_events (application_id, type, detail, actor_admin_id)
      VALUES (${cur.application_id}, 'interview_outcome',
              ${JSON.stringify({ interview_id: interviewId, round: cur.round_no, outcome })}::text::jsonb, ${admin.id})`;
  });
  await audit(admin, { action: "interview.outcome", entityType: "application", entityId: cur.application_id, entityLabel: cur.ref_code, detail: { round: cur.round_no, outcome } });
  return { ok: true };
}

/* --------------------------------------------------------------- emails */

/** Emails an admin can send from Bodhidesk. "Application received" is the only automatic one. */
export const STATUS_EMAILS = ["shortlisted", "qualified", "hired", "on_hold", "rejected"] as const;
export const INTERVIEW_EMAILS = ["interview_invite", "interview_update", "interview_cancel"] as const;
export type CandidateEmailKind = (typeof STATUS_EMAILS)[number] | (typeof INTERVIEW_EMAILS)[number];

export type SentEmail = { kind: CandidateEmailKind; interviewId: string | null; subject: string; at: Date; by: string | null };

/** Every candidate email sent for this application, newest first. */
export async function getSentEmails(applicationId: string): Promise<SentEmail[]> {
  const rows = await db()`
    SELECT e.detail, e.created_at, ad.name AS by
    FROM application_events e LEFT JOIN admins ad ON ad.id = e.actor_admin_id
    WHERE e.application_id = ${applicationId} AND e.type = 'email_sent' ORDER BY e.created_at DESC`;
  return rows.map((r) => ({
    kind: r.detail.kind,
    interviewId: r.detail.interview_id ?? null,
    subject: r.detail.subject ?? "",
    at: r.created_at,
    by: r.by,
  }));
}

/**
 * Builds the email for a kind, checking it fits the candidate's current state
 * (a "shortlisted" email only while shortlisted, a cancellation only for a cancelled interview).
 */
export async function buildCandidateEmail(
  applicationId: string,
  kind: CandidateEmailKind,
  interviewId: string | null,
): Promise<{ ok: true; mail: NonNullable<ReturnType<typeof statusEmail>>; refCode: string } | { ok: false; message: string }> {
  if (!isUuid(applicationId)) return { ok: false, message: "This application no longer exists." };
  const sql = db();
  const [c] = await sql`
    SELECT a.full_name AS name, a.email::text AS email, a.ref_code AS "refCode", a.status, j.title AS "jobTitle"
    FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = ${applicationId}`;
  if (!c) return { ok: false, message: "This application no longer exists." };
  const cand = { name: c.name, email: c.email, refCode: c.refCode, jobTitle: c.jobTitle };

  if ((STATUS_EMAILS as readonly string[]).includes(kind)) {
    if (c.status !== kind) return { ok: false, message: "The candidate's status has changed. Reload the page." };
    const mail = statusEmail(cand, kind);
    return mail ? { ok: true, mail, refCode: c.refCode } : { ok: false, message: "No email for this status." };
  }

  if (!interviewId || !isUuid(interviewId)) return { ok: false, message: "Interview not found." };
  const [iv] = await sql`
    SELECT round_no, scheduled_at, duration_min, mode, meeting_link, location, interviewer, outcome
    FROM interviews WHERE id = ${interviewId} AND application_id = ${applicationId}`;
  if (!iv) return { ok: false, message: "Interview not found." };
  if (kind === "interview_cancel" ? iv.outcome !== "cancelled" : iv.outcome !== "pending")
    return { ok: false, message: "The interview has changed. Reload the page." };
  const input: InterviewMailInput = {
    round: iv.round_no,
    at: new Date(iv.scheduled_at),
    durationMin: iv.duration_min,
    mode: interviewModes[iv.mode as InterviewMode],
    meetingLink: iv.meeting_link,
    location: iv.location,
    interviewer: iv.interviewer,
  };
  const which = kind === "interview_invite" ? "scheduled" : kind === "interview_update" ? "updated" : "cancelled";
  return { ok: true, mail: interviewEmail(cand, input, which), refCode: c.refCode };
}

/** Sends a candidate email now and records it on the history. */
export async function sendCandidateEmail(admin: Admin, applicationId: string, kind: CandidateEmailKind, interviewId: string | null): Promise<ActionResult> {
  const built = await buildCandidateEmail(applicationId, kind, interviewId);
  if (!built.ok) return built;
  const sent = await sendEmail(built.mail);
  if (!sent) return { ok: false, message: "The email could not be sent. Check that email is set up (RESEND_API_KEY) and try again." };
  await db()`
    INSERT INTO application_events (application_id, type, detail, actor_admin_id)
    VALUES (${applicationId}, 'email_sent', ${JSON.stringify({ kind, interview_id: interviewId, subject: built.mail.subject })}::text::jsonb, ${admin.id})`;
  await audit(admin, { action: "application.email", entityType: "application", entityId: applicationId, entityLabel: built.refCode, detail: { kind } });
  return { ok: true, message: `Email sent to ${built.mail.to[0]}.` };
}

/* ---------------------------------------------------------------- notes */

export async function addNote(admin: Admin, id: string, body: string): Promise<ActionResult> {
  const app = await loadForUpdate(id);
  if (!app) return { ok: false, message: "This application no longer exists." };
  const sql = db();
  await sql.begin(async (tx) => {
    const [n] = await tx`INSERT INTO application_notes (application_id, admin_id, body) VALUES (${id}, ${admin.id}, ${body}) RETURNING id`;
    await tx`
      INSERT INTO application_events (application_id, type, detail, actor_admin_id)
      VALUES (${id}, 'note_added', ${JSON.stringify({ note_id: n.id })}::text::jsonb, ${admin.id})`;
  });
  await audit(admin, { action: "note.add", entityType: "application", entityId: id, entityLabel: app.ref_code });
  return { ok: true };
}

export async function editNote(admin: Admin, noteId: string, body: string): Promise<ActionResult> {
  if (!isUuid(noteId)) return { ok: false, message: "Note not found." };
  const sql = db();
  const [n] = await sql`SELECT n.admin_id, n.application_id, a.ref_code FROM application_notes n JOIN applications a ON a.id = n.application_id WHERE n.id = ${noteId}`;
  if (!n) return { ok: false, message: "Note not found." };
  if (n.admin_id !== admin.id) return { ok: false, message: "You can only edit your own notes." };
  await sql`UPDATE application_notes SET body = ${body} WHERE id = ${noteId}`;
  await audit(admin, { action: "note.edit", entityType: "application", entityId: n.application_id, entityLabel: n.ref_code });
  return { ok: true };
}

export async function deleteNote(admin: Admin, noteId: string): Promise<ActionResult> {
  if (!isUuid(noteId)) return { ok: false, message: "Note not found." };
  const sql = db();
  const [n] = await sql`SELECT n.admin_id, n.application_id, a.ref_code FROM application_notes n JOIN applications a ON a.id = n.application_id WHERE n.id = ${noteId}`;
  if (!n) return { ok: false, message: "Note not found." };
  if (n.admin_id !== admin.id && admin.role !== "owner") return { ok: false, message: "You can only delete your own notes." };
  await sql.begin(async (tx) => {
    await tx`DELETE FROM application_notes WHERE id = ${noteId}`;
    await tx`
      INSERT INTO application_events (application_id, type, detail, actor_admin_id)
      VALUES (${n.application_id}, 'note_deleted', ${JSON.stringify({ note_id: noteId })}::text::jsonb, ${admin.id})`;
  });
  await audit(admin, { action: "note.delete", entityType: "application", entityId: n.application_id, entityLabel: n.ref_code });
  return { ok: true };
}

/* -------------------------------------------------------------- deletes */

/** Bucket first, then the row. On a storage error nothing changes. */
export async function deleteResume(admin: Admin, applicationId: string): Promise<ActionResult> {
  if (admin.role !== "owner") return { ok: false, message: "Only the owner can delete resumes." };
  if (!isUuid(applicationId)) return { ok: false, message: "Not found." };
  const sql = db();
  const [r] = await sql`
    SELECT r.id, r.object_key, a.ref_code FROM resumes r JOIN applications a ON a.id = r.application_id WHERE r.application_id = ${applicationId}`;
  if (!r) return { ok: false, message: "This resume was already deleted." };
  try {
    await deleteObject(r.object_key);
  } catch (err) {
    console.error("[resume] storage delete failed", err instanceof Error ? err.message : err);
    return { ok: false, message: "Could not delete the file from storage. Try again." };
  }
  await sql.begin(async (tx) => {
    await tx`DELETE FROM resumes WHERE id = ${r.id}`;
    await tx`INSERT INTO application_events (application_id, type, actor_admin_id) VALUES (${applicationId}, 'resume_deleted', ${admin.id})`;
  });
  await audit(admin, { action: "resume.delete", entityType: "resume", entityId: r.id, entityLabel: r.ref_code });
  return { ok: true, message: "Resume deleted from storage." };
}

async function deleteOne(admin: Admin, id: string): Promise<{ ok: boolean; ref?: string; job?: string }> {
  const sql = db();
  const [a] = await sql`
    SELECT a.ref_code, j.job_code, r.object_key FROM applications a JOIN jobs j ON j.id = a.job_id
    LEFT JOIN resumes r ON r.application_id = a.id WHERE a.id = ${id}`;
  if (!a) return { ok: true };
  if (a.object_key) {
    try {
      await deleteObject(a.object_key);
    } catch (err) {
      console.error("[application] storage delete failed", err instanceof Error ? err.message : err);
      return { ok: false };
    }
  }
  await sql`DELETE FROM applications WHERE id = ${id}`;
  return { ok: true, ref: a.ref_code, job: a.job_code };
}

export async function deleteApplications(admin: Admin, ids: string[]): Promise<ActionResult & { deleted?: number }> {
  if (admin.role !== "owner") return { ok: false, message: "Only the owner can delete applications." };
  const valid = ids.filter(isUuid).slice(0, 200);
  let deleted = 0;
  let failed = 0;
  for (const id of valid) {
    const res = await deleteOne(admin, id);
    if (res.ok) {
      deleted++;
      if (res.ref)
        await audit(admin, { action: valid.length > 1 ? "application.bulk_delete" : "application.delete", entityType: "application", entityId: id, entityLabel: res.ref, detail: { job: res.job } });
    } else failed++;
  }
  if (failed) return { ok: false, message: `Deleted ${deleted}. ${failed} could not be deleted from storage; try again.` };
  return { ok: true, deleted, message: deleted === 1 ? "Application deleted." : `${deleted} applications deleted.` };
}

/* --------------------------------------------------- qualified, dashboard */

export type QualifiedRow = ApplicationRow & { rounds_passed: number; last_interviewer: string | null };

export async function listQualified(_admin: Admin, includeHired: boolean, jobId: string | null): Promise<QualifiedRow[]> {
  const sql = db();
  const statuses = includeHired ? ["qualified", "hired"] : ["qualified"];
  const job = jobId && isUuid(jobId) ? jobId : null;
  return (await sql`
    SELECT ${ROW(sql)},
      (SELECT count(*)::int FROM interviews iv WHERE iv.application_id = a.id AND iv.outcome = 'passed') AS rounds_passed,
      (SELECT iv.interviewer FROM interviews iv WHERE iv.application_id = a.id ORDER BY iv.round_no DESC LIMIT 1) AS last_interviewer
    FROM applications a JOIN jobs j ON j.id = a.job_id LEFT JOIN resumes r ON r.application_id = a.id
    WHERE a.status = ANY(${statuses}::text[]) AND (${job}::uuid IS NULL OR a.job_id = ${job}::uuid)
    ORDER BY a.status_changed_at DESC`) as unknown as QualifiedRow[];
}

export async function dashboardStats() {
  const sql = db();
  const [s] = await sql`
    SELECT
      (SELECT count(*)::int FROM jobs j WHERE j.status = 'open') AS open_jobs,
      (SELECT count(*)::int FROM applications WHERE created_at > now() - interval '7 days') AS last_7_days,
      (SELECT count(*)::int FROM applications WHERE status = 'new') AS awaiting,
      (SELECT count(*)::int FROM interviews WHERE outcome = 'pending' AND scheduled_at BETWEEN now() - interval '2 hours' AND now() + interval '7 days') AS upcoming,
      (SELECT count(*)::int FROM applications WHERE status = 'qualified') AS qualified,
      (SELECT count(*)::int FROM applications a JOIN jobs j ON j.id = a.job_id
        WHERE j.closed_at IS NOT NULL AND j.closed_at < now() - make_interval(months => ${RETENTION_MONTHS}::int) AND a.status <> 'hired') AS retention_due`;
  const upcoming = await sql`
    SELECT iv.id, iv.scheduled_at, iv.mode, iv.meeting_link, iv.round_no, a.id AS application_id, a.full_name, j.title AS job_title
    FROM interviews iv JOIN applications a ON a.id = iv.application_id JOIN jobs j ON j.id = a.job_id
    WHERE iv.outcome = 'pending' AND iv.scheduled_at > now() - interval '2 hours'
    ORDER BY iv.scheduled_at LIMIT 10`;
  const recent = await sql`
    SELECT ${ROW(sql)} FROM applications a JOIN jobs j ON j.id = a.job_id LEFT JOIN resumes r ON r.application_id = a.id
    ORDER BY a.created_at DESC LIMIT 8`;
  return {
    stats: s as { open_jobs: number; last_7_days: number; awaiting: number; upcoming: number; qualified: number; retention_due: number },
    upcoming: upcoming as unknown as {
      id: string;
      scheduled_at: Date;
      mode: InterviewMode;
      meeting_link: string | null;
      round_no: number;
      application_id: string;
      full_name: string;
      job_title: string;
    }[],
    recent: recent as unknown as ApplicationRow[],
  };
}

export async function newApplicationCount(): Promise<number> {
  const [r] = await db()`SELECT count(*)::int AS n FROM applications WHERE status = 'new'`;
  return r.n;
}

/** Resumes for a job's ZIP, oldest first. */
export async function resumesForJob(jobId: string, status: ApplicationStatus | null) {
  return (await db()`
    SELECT a.ref_code, a.full_name, a.email::text AS email, a.phone, a.status, a.created_at,
           a.experience_years::float8 AS experience_years, a.notice_period,
           r.object_key, r.file_type, r.original_name, r.size_bytes, r.uploaded_at
    FROM applications a JOIN resumes r ON r.application_id = a.id
    WHERE a.job_id = ${jobId} AND (${status}::text IS NULL OR a.status = ${status}::text)
    ORDER BY a.created_at`) as unknown as {
    ref_code: string;
    full_name: string;
    email: string;
    phone: string;
    status: ApplicationStatus;
    created_at: Date;
    experience_years: number;
    notice_period: NoticePeriod;
    object_key: string;
    file_type: "pdf" | "doc" | "docx";
    original_name: string;
    size_bytes: number;
    uploaded_at: Date;
  }[];
}

export async function getResumeForDownload(applicationId: string) {
  if (!isUuid(applicationId)) return null;
  const [r] = await db()`
    SELECT r.id, r.object_key, r.file_type, r.content_type, a.ref_code, a.full_name
    FROM resumes r JOIN applications a ON a.id = r.application_id WHERE r.application_id = ${applicationId}`;
  return (r as { id: string; object_key: string; file_type: "pdf" | "doc" | "docx"; content_type: string; ref_code: string; full_name: string }) ?? null;
}
