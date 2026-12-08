"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applicationStatuses, interviewModes, interviewOutcomes, type ApplicationStatus } from "@/content/careers";
import { fromIstInput } from "@/lib/careers/format";
import {
  addNote as addNoteRow,
  changeStatus as changeStatusRow,
  deleteApplications as deleteApplicationsRows,
  deleteNote as deleteNoteRow,
  deleteResume as deleteResumeRow,
  editNote as editNoteRow,
  INTERVIEW_EMAILS,
  STATUS_EMAILS,
  sendCandidateEmail as sendCandidateEmailRow,
  type CandidateEmailKind,
  scheduleInterview as scheduleInterviewRow,
  setInterviewOutcome as setInterviewOutcomeRow,
  updateInterview as updateInterviewRow,
  type ActionResult,
  type InterviewInput,
} from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";

const statusKeys = Object.keys(applicationStatuses) as [ApplicationStatus, ...ApplicationStatus[]];

function refresh(id?: string) {
  if (id) revalidatePath(`/bodhidesk/applications/${id}`);
  revalidatePath("/bodhidesk", "layout");
}

export async function changeStatus(id: string, expected: string, to: string, reason: string | null): Promise<ActionResult> {
  const admin = await requireAdmin();
  const s = z.enum(statusKeys);
  const from = s.safeParse(expected);
  const next = s.safeParse(to);
  if (!from.success || !next.success) return { ok: false, message: "Unknown status." };
  const res = await changeStatusRow(admin, id, from.data, next.data, reason);
  if (res.ok) refresh(id);
  return res;
}

const interviewSchema = z
  .object({
    scheduledAt: z.string(),
    durationMin: z.coerce.number().int().min(10, "At least 10 minutes.").max(480, "At most 8 hours."),
    mode: z.enum(Object.keys(interviewModes) as [keyof typeof interviewModes, ...(keyof typeof interviewModes)[]]),
    meetingLink: z.string().trim().max(500).transform((v) => v || null),
    location: z.string().trim().max(200).transform((v) => v || null),
    interviewer: z.string().trim().min(2, "Enter the interviewer's name.").max(120),
    notes: z.string().trim().max(2000).transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    const at = fromIstInput(v.scheduledAt);
    if (!at) ctx.addIssue({ code: "custom", path: ["scheduledAt"], message: "Choose a date and time." });
    else if (at.getTime() < Date.now() - 24 * 60 * 60 * 1000)
      ctx.addIssue({ code: "custom", path: ["scheduledAt"], message: "That time is more than a day in the past." });
    if (v.mode === "video") {
      let ok = false;
      try {
        ok = new URL(v.meetingLink ?? "").protocol === "https:";
      } catch {}
      if (!ok) ctx.addIssue({ code: "custom", path: ["meetingLink"], message: "Add the meeting link, starting with https://" });
    }
    if (v.mode === "in_person" && !v.location) ctx.addIssue({ code: "custom", path: ["location"], message: "Add where the interview is." });
  });

function toInterview(input: unknown): { ok: true; data: InterviewInput } | { ok: false; fieldErrors: Record<string, string> } {
  const parsed = interviewSchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false, fieldErrors: fe };
  }
  const d = parsed.data;
  return {
    ok: true,
    data: {
      scheduledAt: fromIstInput(d.scheduledAt) as Date,
      durationMin: d.durationMin,
      mode: d.mode,
      meetingLink: d.mode === "video" ? d.meetingLink : null,
      location: d.mode === "in_person" ? d.location : null,
      interviewer: d.interviewer,
      notes: d.notes,
    },
  };
}

export async function scheduleInterview(applicationId: string, input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  const v = toInterview(input);
  if (!v.ok) return { ok: false, message: "Some fields need attention.", fieldErrors: v.fieldErrors };
  const res = await scheduleInterviewRow(admin, applicationId, v.data);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function updateInterview(applicationId: string, interviewId: string, input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  const v = toInterview(input);
  if (!v.ok) return { ok: false, message: "Some fields need attention.", fieldErrors: v.fieldErrors };
  const res = await updateInterviewRow(admin, interviewId, v.data);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function setInterviewOutcome(applicationId: string, interviewId: string, outcome: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!(outcome in interviewOutcomes)) return { ok: false, message: "Unknown outcome." };
  const res = await setInterviewOutcomeRow(admin, interviewId, outcome as keyof typeof interviewOutcomes);
  if (res.ok) refresh(applicationId);
  return res;
}

const noteBody = z.string().trim().min(1, "Write something first.").max(4000, "Keep notes under 4,000 characters.");

export async function addNote(applicationId: string, body: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const b = noteBody.safeParse(body);
  if (!b.success) return { ok: false, message: b.error.issues[0].message };
  const res = await addNoteRow(admin, applicationId, b.data);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function editNote(applicationId: string, noteId: string, body: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const b = noteBody.safeParse(body);
  if (!b.success) return { ok: false, message: b.error.issues[0].message };
  const res = await editNoteRow(admin, noteId, b.data);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function deleteNote(applicationId: string, noteId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const res = await deleteNoteRow(admin, noteId);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function deleteResume(applicationId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const res = await deleteResumeRow(admin, applicationId);
  if (res.ok) refresh(applicationId);
  return res;
}

export async function deleteApplications(ids: string[]): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!Array.isArray(ids) || ids.length === 0) return { ok: false, message: "Nothing selected." };
  const res = await deleteApplicationsRows(admin, ids.map(String));
  revalidatePath("/bodhidesk", "layout");
  return res;
}

const emailKinds = [...STATUS_EMAILS, ...INTERVIEW_EMAILS] as [CandidateEmailKind, ...CandidateEmailKind[]];

/** An admin sends a candidate email by hand. Nothing but "application received" is automatic. */
export async function emailCandidate(applicationId: string, kind: string, interviewId: string | null): Promise<ActionResult> {
  const admin = await requireAdmin();
  const k = z.enum(emailKinds).safeParse(kind);
  if (!k.success) return { ok: false, message: "Unknown email." };
  const res = await sendCandidateEmailRow(admin, applicationId, k.data, interviewId);
  if (res.ok) refresh(applicationId);
  return res;
}
