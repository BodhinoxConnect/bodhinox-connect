import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { InterviewForm, InterviewRowTools, NoteComposer, NoteTools, StatusActions } from "@/components/admin/CandidateTools";
import { Card, PageHeader, SafeLink, StatusBadge } from "@/components/admin/ui";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { applicationStatuses, interviewModes, interviewOutcomes, noticePeriods } from "@/content/careers";
import { deleteApplications, deleteResume } from "@/lib/actions/applications";
import { formatBytes, formatDate, formatDateTime, toIstInput } from "@/lib/careers/format";
import { getApplication, getInterviews, getNotes, getTimeline, type TimelineEvent } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";

export const metadata = { title: "Candidate" };

const outcomeTone = { pending: "neutral", passed: "success", failed: "destructive", no_show: "warning", cancelled: "outline" } as const;

function eventText(e: TimelineEvent): string {
  const label = (s: string | null) => (s && s in applicationStatuses ? applicationStatuses[s as keyof typeof applicationStatuses].label : s ?? "");
  const reason = typeof e.detail?.reason === "string" && e.detail.reason ? ` — “${e.detail.reason}”` : "";
  switch (e.type) {
    case "applied":
      return "Applied";
    case "status_changed":
      return `${label(e.from_status)} → ${label(e.to_status)}${reason}`;
    case "interview_scheduled":
      return `Interview round ${e.detail?.round ?? ""} scheduled`;
    case "interview_updated":
      return "Interview changed";
    case "interview_outcome":
      return `Interview outcome: ${interviewOutcomes[e.detail?.outcome as keyof typeof interviewOutcomes] ?? e.detail?.outcome}`;
    case "resume_deleted":
      return "Resume deleted";
    case "note_added":
      return "Note added";
    default:
      return e.type.replace(/_/g, " ");
  }
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const app = await getApplication(admin, id);
  if (!app) notFound();
  const [interviews, notes, timeline] = await Promise.all([getInterviews(app.id), getNotes(app.id), getTimeline(app.id)]);
  const isOwner = admin.role === "owner";
  const canSchedule = ["new", "shortlisted", "interview_scheduled", "qualified", "on_hold"].includes(app.status);

  const info: [string, React.ReactNode][] = [
    ["Email", <a key="e" className="text-primary hover:underline" href={`mailto:${app.email}`}>{app.email}</a>],
    ["Phone", <a key="p" className="text-primary hover:underline" href={`tel:${app.phone.replace(/[^\d+]/g, "")}`}>{app.phone}</a>],
    ["Lives in", app.current_location],
    ["Current role", [app.current_title, app.current_company].filter(Boolean).join(" at ") || "—"],
    ["Experience", `${app.experience_years} years`],
    ["Can start", noticePeriods[app.notice_period]],
    ["Expected pay", app.expected_salary ?? "—"],
    ["LinkedIn", <SafeLink key="l" href={app.linkedin_url} />],
    ["Portfolio", <SafeLink key="w" href={app.portfolio_url} />],
    ["Applied", formatDateTime(app.created_at)],
  ];

  return (
    <>
      <PageHeader
        title={app.full_name}
        back={{ href: `/bodhidesk/applications`, label: "Applications" }}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={app.status} />
            <span>
              {app.ref_code} · applied for{" "}
              <Link href={`/bodhidesk/jobs/${app.job_id}`} className="text-foreground hover:text-primary">
                {app.job_title}
              </Link>{" "}
              ({app.job_code})
            </span>
          </span>
        }
        actions={
          isOwner ? (
            <ActionButton
              variant="danger"
              run={deleteApplications.bind(null, [app.id])}
              redirectTo="/bodhidesk/applications"
              confirm={{
                title: "Delete this application?",
                body: "Their details, notes, interviews and resume file are removed for good, including from cloud storage. This cannot be undone.",
                confirmLabel: "Delete for good",
                typeToConfirm: "DELETE",
              }}
            >
              Delete application
            </ActionButton>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card title="Move this candidate">
            <StatusActions id={app.id} status={app.status} role={admin.role} />
          </Card>

          <Card title="Interviews">
            {interviews.length ? (
              <ol className="-mt-2 mb-6 divide-y divide-border">
                {interviews.map((iv) => (
                  <li key={iv.id} className="py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">Round {iv.round_no}</span>
                      <Badge tone={outcomeTone[iv.outcome]}>{interviewOutcomes[iv.outcome]}</Badge>
                    </div>
                    <p className="mt-1 text-small">
                      {formatDateTime(iv.scheduled_at)} IST · {iv.duration_min} min · {interviewModes[iv.mode]} · with {iv.interviewer}
                    </p>
                    {iv.meeting_link ? (
                      <p className="text-small">
                        <SafeLink href={iv.meeting_link}>Join link</SafeLink>
                      </p>
                    ) : null}
                    {iv.location ? <p className="text-small text-muted-foreground">{iv.location}</p> : null}
                    {iv.notes ? <p className="mt-1 text-small whitespace-pre-line text-muted-foreground">{iv.notes}</p> : null}
                    <InterviewRowTools
                      applicationId={app.id}
                      interviewId={iv.id}
                      outcome={iv.outcome}
                      initial={{
                        scheduledAt: toIstInput(iv.scheduled_at),
                        durationMin: String(iv.duration_min),
                        mode: iv.mode,
                        meetingLink: iv.meeting_link ?? "",
                        location: iv.location ?? "",
                        interviewer: iv.interviewer,
                        notes: iv.notes ?? "",
                      }}
                    />
                  </li>
                ))}
              </ol>
            ) : null}
            {canSchedule ? (
              <>
                <h3 className="mb-4 text-small font-semibold">{interviews.length ? "Schedule another round" : "Schedule an interview"}</h3>
                <InterviewForm applicationId={app.id} submitLabel="Schedule interview" />
                <p className="mt-3 text-micro text-muted-foreground">Scheduling moves the candidate to Interview scheduled and emails them the invitation. Changing or cancelling the interview emails them too. Notes for the interviewer stay private.</p>
              </>
            ) : !interviews.length ? (
              <p className="text-small text-muted-foreground">Interviews can be scheduled while a candidate is active.</p>
            ) : null}
          </Card>

          {app.cover_note ? (
            <Card title="Cover note">
              <p className="text-small whitespace-pre-line">{app.cover_note}</p>
            </Card>
          ) : null}

          <Card title="Notes">
            {notes.length ? (
              <ul className="-mt-2 mb-4 divide-y divide-border">
                {notes.map((n) => (
                  <li key={n.id} className="py-3">
                    <p className="text-micro text-muted-foreground">
                      {n.admin_name ?? "Removed admin"} · {formatDateTime(n.created_at)}
                      {n.updated_at > n.created_at ? " · edited" : ""}
                    </p>
                    <p className="mt-1 text-small whitespace-pre-line">{n.body}</p>
                    {n.admin_id === admin.id || isOwner ? <NoteTools applicationId={app.id} noteId={n.id} body={n.body} /> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <NoteComposer applicationId={app.id} />
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Resume">
            {app.resume ? (
              <>
                <p className="text-small break-all">{app.resume.original_name}</p>
                <p className="text-micro text-muted-foreground">
                  {app.resume.file_type.toUpperCase()} · {formatBytes(app.resume.size_bytes)} · uploaded {formatDate(app.resume.uploaded_at)}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href={`/bodhidesk/files/resumes/${app.id}`} className={buttonClasses({ variant: "primary", size: "sm" })}>
                    Download
                  </a>
                  {app.resume.file_type === "pdf" ? (
                    <a href={`/bodhidesk/files/resumes/${app.id}?mode=open`} target="_blank" rel="noopener" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                      Open
                    </a>
                  ) : null}
                  {isOwner ? (
                    <ActionButton
                      variant="ghost"
                      run={deleteResume.bind(null, app.id)}
                      confirm={{
                        title: "Delete the resume file?",
                        body: "The file is removed from cloud storage for good. The application and its history stay. Download a copy first if you need one.",
                        confirmLabel: "Delete file",
                      }}
                    >
                      Delete file
                    </ActionButton>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-small text-muted-foreground">
                {app.resume_deleted_at ? `The file was deleted on ${formatDate(app.resume_deleted_at)}.` : "No resume on file."}
              </p>
            )}
          </Card>

          <Card title="Details">
            <dl className="space-y-3 text-small">
              {info.map(([k, val]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words">{val}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-micro text-muted-foreground">
              Consent given {formatDateTime(app.consent_at)} (notice {app.consent_version}).
            </p>
          </Card>

          <Card title="History">
            <ol className="space-y-3 text-small">
              {timeline.map((e) => (
                <li key={e.id}>
                  <p>{eventText(e)}</p>
                  <p className="text-micro text-muted-foreground">
                    {formatDateTime(e.created_at)}
                    {e.actor_name ? ` · ${e.actor_name}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
