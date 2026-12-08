import Link from "next/link";
import { ArrowRight, Briefcase, CalendarClock, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { workModes } from "@/content/careers";
import { employmentLabel, formatDate, formatExperience, formatLocations, formatPay } from "@/lib/careers/format";
import type { Job } from "@/lib/server/jobs";

/** One open role in the careers list. */
export function JobCard({ job }: { job: Job }) {
  const pay = formatPay(job);
  return (
    <Link
      href={`/careers/${job.slug}`}
      className="group block rounded-card border border-border bg-card p-5 transition-[border-color,box-shadow] duration-150 hover:border-primary hover:shadow-[var(--shadow-soft)] sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-small text-muted-foreground">{job.department}</p>
          <h3 className="mt-1 text-h3 text-foreground group-hover:text-primary">{job.title}</h3>
        </div>
        <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone="primary">{employmentLabel(job)}</Badge>
        <Badge tone="neutral">{workModes[job.work_mode]}</Badge>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-small text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <MapPin className="size-4" aria-hidden />
          {formatLocations(job)}
        </li>
        <li className="flex items-center gap-1.5">
          <Briefcase className="size-4" aria-hidden />
          {formatExperience(job.experience_min_years, job.experience_max_years)}
        </li>
        {job.application_deadline ? (
          <li className="flex items-center gap-1.5">
            <CalendarClock className="size-4" aria-hidden />
            Apply by {formatDate(job.application_deadline)}
          </li>
        ) : null}
      </ul>

      {pay ? <p className="mt-3 text-small font-medium text-foreground">{pay}</p> : null}
      <p className="mt-3 text-micro text-muted-foreground">{job.job_code}</p>
    </Link>
  );
}
