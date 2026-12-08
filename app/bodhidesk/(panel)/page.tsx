import Link from "next/link";
import { Card, EmptyState, Notice, PageHeader, StatCard, StatusBadge } from "@/components/admin/ui";
import { buttonClasses } from "@/components/ui/Button";
import { interviewModes, RETENTION_MONTHS } from "@/content/careers";
import { formatDate, formatDateTime } from "@/lib/careers/format";
import { dashboardStats } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";

export const metadata = { title: "Dashboard" };

export default async function Page() {
  const admin = await requireAdmin();
  const { stats, upcoming, recent } = await dashboardStats();

  return (
    <>
      <PageHeader
        title={`Hello, ${admin.name.split(" ")[0]}`}
        description="Open roles, new applications and the interviews coming up."
        actions={
          <Link href="/bodhidesk/jobs/new" className={buttonClasses({ variant: "primary", size: "sm" })}>
            Post a job
          </Link>
        }
      />

      {stats.retention_due > 0 && admin.role === "owner" ? (
        <div className="mb-6">
          <Notice tone="warning">
            {stats.retention_due} application{stats.retention_due === 1 ? " is" : "s are"} past the {RETENTION_MONTHS} month retention period.{" "}
            <Link href="/bodhidesk/applications?retention=due" className="font-medium underline underline-offset-4">
              Review and delete
            </Link>
          </Notice>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Open jobs" value={stats.open_jobs} href="/bodhidesk/jobs?status=open" />
        <StatCard label="Applied, last 7 days" value={stats.last_7_days} href="/bodhidesk/applications" />
        <StatCard label="Awaiting review" value={stats.awaiting} href="/bodhidesk/applications?status=new" />
        <StatCard label="Interviews, next 7 days" value={stats.upcoming} href="/bodhidesk/applications?status=interview_scheduled" />
        <StatCard label="Qualified" value={stats.qualified} href="/bodhidesk/qualified" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Upcoming interviews">
          {upcoming.length ? (
            <ul className="-my-2 divide-y divide-border">
              {upcoming.map((i) => (
                <li key={i.id} className="py-3">
                  <Link href={`/bodhidesk/applications/${i.application_id}`} className="font-medium hover:text-primary">
                    {i.full_name}
                  </Link>
                  <p className="text-small text-muted-foreground">
                    {i.job_title} · Round {i.round_no} · {interviewModes[i.mode]}
                  </p>
                  <p className="text-small">{formatDateTime(i.scheduled_at)} IST</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No interviews scheduled" />
          )}
        </Card>
        <Card
          title="Recent applications"
          actions={
            <Link href="/bodhidesk/applications" className="text-small text-primary">
              See all
            </Link>
          }
        >
          {recent.length ? (
            <ul className="-my-2 divide-y divide-border">
              {recent.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/bodhidesk/applications/${a.id}`} className="font-medium hover:text-primary">
                      {a.full_name}
                    </Link>
                    <p className="truncate text-small text-muted-foreground">
                      {a.job_title} · {formatDate(a.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No applications yet">Applications appear here as soon as candidates apply.</EmptyState>
          )}
        </Card>
      </div>
    </>
  );
}
