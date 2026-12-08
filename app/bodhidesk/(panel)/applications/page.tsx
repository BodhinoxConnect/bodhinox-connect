import Link from "next/link";
import { ApplicationsTable } from "@/components/admin/ApplicationsTable";
import { EmptyState, Notice, PageHeader, Pagination } from "@/components/admin/ui";
import { buttonClasses } from "@/components/ui/Button";
import { applicationStatuses, RETENTION_MONTHS, type ApplicationStatus } from "@/content/careers";
import { listApplications, PAGE_SIZE } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";
import { listJobs } from "@/lib/server/jobs";

export const metadata = { title: "Applications" };

type SP = { job?: string; status?: string; q?: string; from?: string; to?: string; sort?: string; page?: string; retention?: string };

const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const ctl = "h-10 rounded-control border border-input bg-card px-3 text-small focus:border-primary";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = sp.status && sp.status in applicationStatuses ? (sp.status as ApplicationStatus) : null;
  const sort = sp.sort === "oldest" || sp.sort === "name" ? sp.sort : "newest";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const retentionDue = sp.retention === "due" && admin.role === "owner";

  const [jobs, { rows, total }] = await Promise.all([
    listJobs(admin, {}),
    listApplications(admin, {
      jobId: sp.job ?? null,
      statuses: status ? [status] : [],
      q: sp.q ?? null,
      from: date(sp.from),
      to: date(sp.to),
      sort,
      page,
      retentionDue,
    }),
  ]);

  const hrefFor = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v && k !== "page") u.set(k, v);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `/bodhidesk/applications${s ? `?${s}` : ""}`;
  };
  const filtered = Boolean(sp.job || status || sp.q || sp.from || sp.to || retentionDue);

  return (
    <>
      <PageHeader title="Applications" description="Everyone who applied, across all jobs." />

      {retentionDue ? (
        <div className="mb-4">
          <Notice tone="warning">
            Showing applications for jobs closed more than {RETENTION_MONTHS} months ago (hires excluded). Select and delete them to keep to the
            privacy notice.
          </Notice>
        </div>
      ) : null}

      <form className="mb-4 flex flex-wrap items-end gap-2 rounded-card border border-border bg-card p-4" role="search">
        {retentionDue ? <input type="hidden" name="retention" value="due" /> : null}
        <label className="grid gap-1 text-micro text-muted-foreground">
          Search
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Name, email, phone or ref" className={`${ctl} w-56`} />
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          Job
          <select name="job" defaultValue={sp.job ?? ""} className={`${ctl} max-w-56`}>
            <option value="">All jobs</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} ({j.job_code})
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          Status
          <select name="status" defaultValue={status ?? ""} className={ctl}>
            <option value="">Any status</option>
            {Object.entries(applicationStatuses).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          Applied from
          <input type="date" name="from" defaultValue={date(sp.from) ?? ""} className={ctl} />
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          to
          <input type="date" name="to" defaultValue={date(sp.to) ?? ""} className={ctl} />
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          Sort
          <select name="sort" defaultValue={sort} className={ctl}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A to Z</option>
          </select>
        </label>
        <button type="submit" className={buttonClasses({ variant: "primary", size: "sm" })}>
          Apply filters
        </button>
        {filtered ? (
          <Link href="/bodhidesk/applications" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            Clear
          </Link>
        ) : null}
      </form>

      {rows.length ? (
        <>
          <ApplicationsTable rows={rows} canDelete={admin.role === "owner"} />
          <Pagination page={page} total={total} pageSize={PAGE_SIZE} hrefFor={hrefFor} />
        </>
      ) : (
        <div className="rounded-card border border-border bg-card">
          <EmptyState title={filtered ? "No applications match" : "No applications yet"}>
            {filtered ? "Try other filters." : "When candidates apply on the careers page, they appear here."}
          </EmptyState>
        </div>
      )}
    </>
  );
}
