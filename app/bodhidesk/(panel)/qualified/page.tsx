import Link from "next/link";
import { EmptyState, PageHeader, StatusBadge, table } from "@/components/admin/ui";
import { cx } from "@/components/ui/cx";
import { formatDate } from "@/lib/careers/format";
import { listQualified } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";
import { listJobs } from "@/lib/server/jobs";

export const metadata = { title: "Qualified candidates" };

export default async function Page({ searchParams }: { searchParams: Promise<{ job?: string; hired?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const includeHired = sp.hired === "1";
  const [jobs, rows] = await Promise.all([listJobs(admin, {}), listQualified(admin, includeHired, sp.job ?? null)]);
  const ctl = "h-10 rounded-control border border-input bg-card px-3 text-small focus:border-primary";

  return (
    <>
      <PageHeader title="Qualified candidates" description="Everyone who passed their interviews, in one place, newest first." />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-micro text-muted-foreground">
          Job
          <select name="job" defaultValue={sp.job ?? ""} className={ctl}>
            <option value="">All jobs</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} ({j.job_code})
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-10 items-center gap-2 text-small">
          <input type="checkbox" name="hired" value="1" defaultChecked={includeHired} className="size-4 accent-[var(--color-primary)]" />
          Include hired
        </label>
        <button type="submit" className="h-10 rounded-full border border-border bg-card px-4 text-small hover:bg-accent">
          Show
        </button>
      </form>

      {rows.length ? (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.head}>
              <tr>
                <th className={table.th}>Candidate</th>
                <th className={table.th}>Job</th>
                <th className={table.th}>Status</th>
                <th className={cx(table.th, "text-right")}>Rounds passed</th>
                <th className={table.th}>Last interviewer</th>
                <th className={table.th}>Qualified on</th>
                <th className={table.th}>
                  <span className="sr-only">Resume</span>
                </th>
              </tr>
            </thead>
            <tbody className={table.body}>
              {rows.map((r) => (
                <tr key={r.id} className={table.row}>
                  <td className={table.td}>
                    <Link href={`/bodhidesk/applications/${r.id}`} className="font-medium hover:text-primary">
                      {r.full_name}
                    </Link>
                    <p className="text-micro text-muted-foreground">
                      {r.email} · {r.phone}
                    </p>
                  </td>
                  <td className={table.td}>
                    {r.job_title}
                    <p className="text-micro text-muted-foreground">{r.job_code}</p>
                  </td>
                  <td className={table.td}>
                    <StatusBadge status={r.status} />
                  </td>
                  <td className={cx(table.td, "text-right tabular-nums")}>{r.rounds_passed}</td>
                  <td className={table.td}>{r.last_interviewer ?? "—"}</td>
                  <td className={table.td}>{formatDate(r.status_changed_at)}</td>
                  <td className={cx(table.td, "text-right")}>
                    {r.resume_id ? (
                      <a href={`/bodhidesk/files/resumes/${r.id}`} className="text-primary hover:underline">
                        Resume
                      </a>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-card border border-border bg-card">
          <EmptyState title="No qualified candidates yet">Move a candidate to Qualified after they pass their interviews.</EmptyState>
        </div>
      )}
    </>
  );
}
