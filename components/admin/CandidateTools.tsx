"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import {
  addNote,
  changeStatus,
  deleteNote,
  editNote,
  emailCandidate,
  scheduleInterview,
  setInterviewOutcome,
  updateInterview,
} from "@/lib/actions/applications";
import { ActionButton } from "@/components/admin/ActionButton";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { describe, Field, Select, TextArea, TextInput } from "@/components/ui/form";
import { applicationStatuses, interviewModes, interviewOutcomes, type ApplicationStatus, type InterviewMode } from "@/content/careers";
import { canMove, reasonRequired, transitions } from "@/lib/careers/transitions";

/* ------------------------------------------------------------ emails */

/** Preview link plus a Send button behind a confirm. Used for status and interview emails. */
export function EmailCandidateButton({
  applicationId,
  kind,
  interviewId = null,
  label,
  to,
  sentAt,
}: {
  applicationId: string;
  kind: string;
  interviewId?: string | null;
  label: string;
  to: string;
  /** Already-formatted date of the last send, if any. */
  sentAt?: string | null;
}) {
  const preview = `/bodhidesk/files/email-preview/${applicationId}?kind=${kind}${interviewId ? `&interview=${interviewId}` : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={preview} target="_blank" rel="noopener" className={buttonClasses({ variant: "ghost", size: "sm" })}>
        Preview
      </a>
      <ActionButton
        variant={sentAt ? "secondary" : "primary"}
        run={() => emailCandidate(applicationId, kind, interviewId)}
        confirm={{
          title: sentAt ? `Send "${label}" again?` : `Send "${label}"?`,
          body: (
            <>
              This email goes to <strong>{to}</strong> now. It cannot be called back.{" "}
              <a href={preview} target="_blank" rel="noopener" className="text-primary hover:underline">
                Preview it first
              </a>
              {sentAt ? `. It was already sent on ${sentAt}.` : "."}
            </>
          ),
          confirmLabel: "Send email",
        }}
      >
        {sentAt ? "Send again" : `Email ${label.toLowerCase()}`}
      </ActionButton>
      {sentAt ? <span className="text-micro text-muted-foreground">Sent {sentAt}</span> : null}
    </div>
  );
}

/* ------------------------------------------------------------ status */

export function StatusActions({ id, status, role }: { id: string; status: ApplicationStatus; role: "owner" | "hr" }) {
  const next = transitions[status].filter((to) => canMove(status, to, role) && to !== "interview_scheduled");
  if (next.length === 0) return <p className="text-small text-muted-foreground">No moves available from here.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((to) => {
        const needsReason = reasonRequired(status, to);
        const label = verb[to] ?? `Move to ${applicationStatuses[to].label}`;
        return (
          <ActionButton
            key={to}
            variant={to === "rejected" ? "danger" : to === "qualified" || to === "shortlisted" || to === "hired" ? "primary" : "secondary"}
            run={(reason) => changeStatus(id, status, to, reason.trim() || null)}
            confirm={
              needsReason || to === "hired"
                ? {
                    title: `${label}?`,
                    body: "Nothing is emailed. Send the candidate an update from Email the candidate when you are ready.",
                    inputLabel: needsReason ? "Reason (only the team sees this)" : "Note (optional)",
                    inputRequired: needsReason,
                    confirmLabel: label,
                  }
                : undefined
            }
          >
            {label}
          </ActionButton>
        );
      })}
      <p className="basis-full text-small text-muted-foreground">Moving a candidate does not email them. Send updates from Email the candidate.</p>
    </div>
  );
}

const verb: Partial<Record<ApplicationStatus, string>> = {
  shortlisted: "Shortlist",
  qualified: "Mark qualified",
  hired: "Mark hired",
  on_hold: "Put on hold",
  rejected: "Reject",
  withdrawn: "Mark withdrawn",
};

/* --------------------------------------------------------- interviews */

export type InterviewValues = {
  scheduledAt: string;
  durationMin: string;
  mode: InterviewMode;
  meetingLink: string;
  location: string;
  interviewer: string;
  notes: string;
};

export const blankInterview: InterviewValues = {
  scheduledAt: "",
  durationMin: "45",
  mode: "video",
  meetingLink: "",
  location: "",
  interviewer: "",
  notes: "",
};

/** Schedule a new round (applicationId only) or edit one (with interviewId). */
export function InterviewForm({
  applicationId,
  interviewId,
  initial = blankInterview,
  onDone,
  submitLabel,
}: {
  applicationId: string;
  interviewId?: string;
  initial?: InterviewValues;
  onDone?: () => void;
  submitLabel: string;
}) {
  const router = useRouter();
  const uid = useId();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof InterviewValues>(k: K, val: InterviewValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const f = (k: string) => `${uid}-${k}`;
  const a = (k: string, hint?: unknown) => ({ id: f(k), ...describe(f(k), { hint, error: errors[k] }) });

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        start(async () => {
          const res = interviewId ? await updateInterview(applicationId, interviewId, v) : await scheduleInterview(applicationId, v);
          if (!res.ok) {
            setErrors(res.fieldErrors ?? {});
            setMessage(res.message);
            return;
          }
          setErrors({});
          if (!interviewId) setV(blankInterview);
          onDone?.();
          router.refresh();
        });
      }}
    >
      <Field id={f("scheduledAt")} label="Date and time (IST)" required error={errors.scheduledAt}>
        <TextInput {...a("scheduledAt")} type="datetime-local" value={v.scheduledAt} error={errors.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} />
      </Field>
      <Field id={f("durationMin")} label="Length (minutes)" error={errors.durationMin}>
        <TextInput {...a("durationMin")} type="number" min={10} max={480} step={5} value={v.durationMin} error={errors.durationMin} onChange={(e) => set("durationMin", e.target.value)} />
      </Field>
      <Field id={f("mode")} label="How">
        <Select id={f("mode")} value={v.mode} onChange={(e) => set("mode", e.target.value as InterviewMode)}>
          {Object.entries(interviewModes).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={f("interviewer")} label="Interviewer" required error={errors.interviewer}>
        <TextInput {...a("interviewer")} value={v.interviewer} maxLength={120} error={errors.interviewer} onChange={(e) => set("interviewer", e.target.value)} />
      </Field>
      {v.mode === "video" ? (
        <Field id={f("meetingLink")} label="Meeting link" required error={errors.meetingLink} className="sm:col-span-2">
          <TextInput {...a("meetingLink")} type="url" placeholder="https://" value={v.meetingLink} maxLength={500} error={errors.meetingLink} onChange={(e) => set("meetingLink", e.target.value)} />
        </Field>
      ) : null}
      {v.mode === "in_person" ? (
        <Field id={f("location")} label="Where" required error={errors.location} className="sm:col-span-2">
          <TextInput {...a("location")} value={v.location} maxLength={200} error={errors.location} onChange={(e) => set("location", e.target.value)} />
        </Field>
      ) : null}
      <Field id={f("notes")} label="Notes for the interviewer" optional error={errors.notes} className="sm:col-span-2">
        <TextArea {...a("notes")} rows={2} maxLength={2000} value={v.notes} error={errors.notes} onChange={(e) => set("notes", e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClasses({ variant: "primary", size: "sm" })}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onDone && interviewId ? (
          <button type="button" className={buttonClasses({ variant: "ghost", size: "sm" })} onClick={onDone}>
            Cancel
          </button>
        ) : null}
        {message ? (
          <p role="alert" className="text-small text-destructive">
            {message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function InterviewRowTools({
  applicationId,
  interviewId,
  outcome,
  initial,
}: {
  applicationId: string;
  interviewId: string;
  outcome: keyof typeof interviewOutcomes;
  initial: InterviewValues;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const uid = useId();

  if (editing)
    return (
      <div className="mt-4 rounded-control border border-border p-4">
        <InterviewForm applicationId={applicationId} interviewId={interviewId} initial={initial} submitLabel="Save changes" onDone={() => setEditing(false)} />
      </div>
    );

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <label htmlFor={`${uid}-o`} className="text-small text-muted-foreground">
        Outcome
      </label>
      <select
        id={`${uid}-o`}
        value={outcome}
        disabled={pending}
        className="h-9 rounded-control border border-input bg-card px-2 text-small focus:border-primary"
        onChange={(e) => {
          const o = e.target.value;
          setError(null);
          start(async () => {
            const r = await setInterviewOutcome(applicationId, interviewId, o);
            if (!r.ok) setError(r.message);
            router.refresh();
          });
        }}
      >
        {Object.entries(interviewOutcomes).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      {outcome === "pending" ? (
        <button type="button" className="text-small text-primary hover:underline" onClick={() => setEditing(true)}>
          Edit or reschedule
        </button>
      ) : null}
      {error ? (
        <span role="alert" className="text-small text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------- notes */

export function NoteComposer({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await addNote(applicationId, body);
          if (!r.ok) return setError(r.message);
          setBody("");
          router.refresh();
          ref.current?.focus();
        });
      }}
    >
      <label htmlFor="note-new" className="sr-only">
        Add a note
      </label>
      <TextArea ref={ref} id="note-new" rows={3} maxLength={4000} value={body} placeholder="Add a note for the team" error={error} onChange={(e) => setBody(e.target.value)} />
      <div className="mt-2 flex items-center gap-3">
        <button type="submit" disabled={pending || !body.trim()} className={buttonClasses({ variant: "secondary", size: "sm" })}>
          {pending ? "Adding…" : "Add note"}
        </button>
        {error ? (
          <span role="alert" className="text-small text-destructive">
            {error}
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function NoteTools({ applicationId, noteId, body: initial }: { applicationId: string; noteId: string; body: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (editing)
    return (
      <div className="mt-2">
        <TextArea aria-label="Edit note" rows={3} maxLength={4000} value={body} error={error} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            disabled={pending}
            className={buttonClasses({ variant: "primary", size: "sm" })}
            onClick={() =>
              start(async () => {
                const r = await editNote(applicationId, noteId, body);
                if (!r.ok) return setError(r.message);
                setEditing(false);
                router.refresh();
              })
            }
          >
            Save
          </button>
          <button type="button" className={buttonClasses({ variant: "ghost", size: "sm" })} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </div>
    );

  return (
    <div className={cx("mt-1 flex gap-3 text-micro")}>
      <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setEditing(true)}>
        Edit
      </button>
      <ActionButton
        variant="ghost"
        className="h-auto px-0 text-micro text-muted-foreground"
        run={() => deleteNote(applicationId, noteId)}
        confirm={{ title: "Delete this note?", confirmLabel: "Delete note" }}
      >
        Delete
      </ActionButton>
    </div>
  );
}
