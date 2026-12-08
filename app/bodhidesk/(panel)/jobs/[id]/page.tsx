import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { ApplicationsTable } from "@/components/admin/ApplicationsTable";
import { Card, EmptyState, JobStatusBadge, Notice, PageHeader } from "@/components/admin/ui";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { applicationStatuses, type ApplicationStatus } from "@/content/careers";
import { changeJobStatus, deleteJob, duplicateJob } from "@/lib/actions/jobs";
import { employmentLabel, formatDate, formatDuration, formatExperience, formatLocations, formatPay } from "@/lib/careers/format";
import { listApplications } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";
import { getJob, jobStatusCounts } from "@/lib/server/jobs";

export const metadata = { title: "Job" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; saved?: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const job = await getJob(admin, id);
  if (!job) notFound();

  const status = sp.status && sp.status in applicationStatuses ? (sp.status as ApplicationStatus) : null;
  const [counts, { rows, total }] = await Promise.all([
    jobStatusCounts(job.id),
    listApplications(admin, { jobId: job.id, statuses: status ? [status] : [], page: 1 }),
  ]);
  const isOwner = admin.role === "owner";
  const zipParts = Math.max(1, Math.ceil((status ? counts[status] ?? 0 : counts.all) / 100));
  const pay = formatPay(job);
  const duration = formatDuration(job.duration_value, job.duration_unit);

  const facts: [string, string][] = [
    ["Job code", job.job_code],
    ["Department", job.department],
    ["Type", employmentLabel(job)],
    ...(duration ? ([["Duration", duration]] as [string, string][]) : []),
    ["Location", formatLocations(job)],
    ["Experience", formatExperience(job.experience_min_years, job.experience_max_years)],
    ["Pay", pay ? `${pay}${job.comp_visible ? "" : " (hidden on the site)"}` : "Not shown"],
    ["Openings", String(job.openings)],
    ["Posted", formatDate(job.posted_at)],
    ["Apply by", job.application_deadline ? formatDate(job.application_deadline) : "No deadline"],
  ];

  const tab = (s: ApplicationStatus | null, label: string, n: number) => (
    <Link
      key={label}
      href={s ? `/bodhidesk/jobs/${job.id}?status=${s}` : `/bodhidesk/jobs/${job.id}`}
      aria-current={s === status ? "page" : undefined}
      className={cx(
        "rounded-full px-3 py-1.5 text-small",
        s === status ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {label} <span className="tabular-nums opacity-70">{n}</span>
    </Link>
  );

  return (
    <>
      <PageHeader
        title={job.title}
        back={{ href: "/bodhidesk/jobs", label: "Jobs" }}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.status} accepting={job.accepting} />
            <span>{job.job_code}</span>
          </span>
        }
        actions={
          <>
            {job.status !== "draft" ? (
              <a href={`/careers/${job.slug}`} target="_blank" rel="noopener" className={buttonClasses({ variant: "ghost", size: "sm" })}>
                View on site
              </a>
            ) : null}
            <Link href={`/bodhidesk/jobs/${job.id}/edit`} className={buttonClasses({ variant: "secondary", size: "sm" })}>
              {job.status === "draft" ? "Edit and publish" : "Edit"}
            </Link>
            {job.status === "open" ? (
              <ActionButton
                run={changeJobStatus.bind(null, job.id, "closed")}
                confirm={{
                  title: "Close this job?",
                  body: "It stops taking applications and leaves the careers page. Applications you already have stay here.",
                  confirmLabel: "Close job",
                }}
              >
                Close
              </ActionButton>
            ) : null}
            {job.status === "closed" ? <ActionButton run={changeJobStatus.bind(null, job.id, "open")}>Reopen</ActionButton> : null}
            <ActionButton run={duplicateJob.bind(null, job.id)} redirectTo="/bodhidesk/jobs/{id}/edit">
              Duplicate
            </ActionButton>
            {isOwner || counts.all === 0 ? (
              <ActionButton
                variant="danger"
                run={deleteJob.bind(null, job.id)}
                redirectTo="/bodhidesk/jobs"
                confirm={{
                  title: "Delete this job?",
                  body:
                    counts.all > 0
                      ? `This also deletes its ${counts.all} application${counts.all === 1 ? "" : "s"} and their resume files from cloud storage. This cannot be undone.`
                      : "This cannot be undone.",
                  confirmLabel: "Delete for good",
                  typeToConfirm: job.job_code,
                }}
              >
                Delete
              </ActionButton>
            ) : null}
          </>
        }
      />

      {sp.saved ? (
        <div className="mb-6">
          <Notice tone="success">{sp.saved === "published" && job.status === "open" ? "Saved. The job is live on the careers page." : "Saved."}</Notice>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4 lg:order-2">
          <Card title="Details">
            <dl className="space-y-3 text-small">
              {facts.map(([k, val]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>

        <div className="min-w-0 lg:order-1">
          <Card
            title="Applications"
            actions={
              counts.all > 0 ? (
                <span className="flex flex-wrap gap-2">
                  {Array.from({ length: zipParts }, (_, i) => (
                    <a
                      key={i}
                      href={`/bodhidesk/files/jobs/${job.id}/resumes.zip?${new URLSearchParams({ ...(status ? { status } : {}), ...(i ? { part: String(i + 1) } : {}) })}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      {zipParts > 1 ? `Resumes ZIP, part ${i + 1}` : "Download resumes (ZIP)"}
                    </a>
                  ))}
                </span>
              ) : null
            }
          >
            <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-1">
              {tab(null, "All", counts.all)}
              {(Object.keys(applicationStatuses) as ApplicationStatus[])
                .filter((s) => counts[s])
                .map((s) => tab(s, applicationStatuses[s].label, counts[s]))}
            </nav>
            {rows.length ? (
              <>
                <ApplicationsTable rows={rows} canDelete={isOwner} showJob={false} />
                {total > rows.length ? (
                  <p className="mt-3 text-small">
                    <Link className="text-primary underline underline-offset-4" href={`/bodhidesk/applications?job=${job.id}${status ? `&status=${status}` : ""}`}>
                      See all {total}
                    </Link>
                  </p>
                ) : null}
              </>
            ) : (
              <EmptyState title="No applications here yet" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
