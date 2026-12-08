import Link from "next/link";
import { EmptyState, JobStatusBadge, PageHeader, table } from "@/components/admin/ui";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { jobStatuses, type JobStatus } from "@/content/careers";
import { employmentLabel, formatDate } from "@/lib/careers/format";
import { requireAdmin } from "@/lib/server/auth";
import { listJobs } from "@/lib/server/jobs";

export const metadata = { title: "Jobs" };

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = sp.status && sp.status in jobStatuses ? (sp.status as JobStatus) : null;
  const jobs = await listJobs(admin, { status, q: sp.q ?? null });

  const tab = (s: JobStatus | null, label: string) => {
    const href = s ? `/bodhidesk/jobs?status=${s}` : "/bodhidesk/jobs";
    const active = s === status;
    return (
      <Link
        key={label}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cx("rounded-full px-3 py-1.5 text-small", active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <PageHeader
        title="Jobs"
        description="Every job has a code like BXC-2026-0001 that stays the same for its whole life."
        actions={
          <Link href="/bodhidesk/jobs/new" className={buttonClasses({ variant: "primary", size: "sm" })}>
            Post a job
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-1">
          {tab(null, "All")}
          {tab("open", "Open")}
          {tab("draft", "Drafts")}
          {tab("closed", "Closed")}
        </nav>
        <form className="flex gap-2" role="search">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <label htmlFor="jobs-q" className="sr-only">
            Search jobs
          </label>
          <input
            id="jobs-q"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Title or job code"
            className="h-9 w-56 rounded-full border border-input bg-card px-4 text-small focus:border-primary"
          />
        </form>
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-card border border-border bg-card">
          <EmptyState title={sp.q || status ? "No jobs match" : "No jobs yet"}>
            {sp.q || status ? "Try another filter." : "Post your first job and it appears on the careers page once published."}
          </EmptyState>
        </div>
      ) : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.head}>
              <tr>
                <th className={table.th}>Job</th>
                <th className={table.th}>Type</th>
                <th className={table.th}>Status</th>
                <th className={cx(table.th, "text-right")}>Applications</th>
                <th className={table.th}>Posted</th>
                <th className={table.th}>Apply by</th>
              </tr>
            </thead>
            <tbody className={table.body}>
              {jobs.map((j) => (
                <tr key={j.id} className={table.row}>
                  <td className={table.td}>
                    <Link href={`/bodhidesk/jobs/${j.id}`} className="font-medium hover:text-primary">
                      {j.title}
                    </Link>
                    <p className="text-micro text-muted-foreground">
                      {j.job_code} · {j.department}
                    </p>
                  </td>
                  <td className={table.td}>{employmentLabel(j)}</td>
                  <td className={table.td}>
                    <JobStatusBadge status={j.status} accepting={j.accepting} />
                  </td>
                  <td className={cx(table.td, "text-right tabular-nums")}>
                    <Link href={`/bodhidesk/applications?job=${j.id}`} className="hover:text-primary">
                      {j.applications}
                    </Link>
                    {j.new_applications ? <span className="ml-1 text-micro text-primary">({j.new_applications} new)</span> : null}
                  </td>
                  <td className={table.td}>{formatDate(j.posted_at)}</td>
                  <td className={table.td}>{j.application_deadline ? formatDate(j.application_deadline) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
