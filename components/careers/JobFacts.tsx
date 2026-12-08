import { countries, workModes } from "@/content/careers";
import {
  employmentLabel,
  formatDate,
  formatDuration,
  formatExperience,
  formatPay,
} from "@/lib/careers/format";
import type { Job } from "@/lib/server/jobs";

/** Key facts about a job as a definition list. */
export function JobFacts({ job }: { job: Job }) {
  const pay = formatPay(job);
  const duration = formatDuration(job.duration_value, job.duration_unit);
  const where =
    job.work_mode === "remote"
      ? job.remote_countries.map((c) => countries[c as keyof typeof countries] ?? c).join(", ") || "Anywhere"
      : job.locations.map((l) => `${l.city}, ${l.region}`).join("; ");

  const rows: [string, string][] = [
    ["Job type", employmentLabel(job)],
    ...(duration ? ([["Duration", duration]] as [string, string][]) : []),
    ["Work mode", workModes[job.work_mode]],
    [job.work_mode === "remote" ? "Open to people in" : job.locations.length > 1 ? "Locations" : "Location", where],
    ["Experience", formatExperience(job.experience_min_years, job.experience_max_years)],
    [job.employment_type === "internship" ? "Stipend" : "Pay", pay ?? "Not disclosed"],
    ...(job.comp_visible && job.comp_note ? ([["Pay note", job.comp_note]] as [string, string][]) : []),
    ["Openings", String(job.openings)],
    ...(job.start_date ? ([["Start date", formatDate(job.start_date)]] as [string, string][]) : []),
    ...(job.work_schedule ? ([["Schedule", job.work_schedule]] as [string, string][]) : []),
    ...(job.application_deadline ? ([["Apply by", formatDate(job.application_deadline)]] as [string, string][]) : []),
  ];

  return (
    <dl className="divide-y divide-border text-small">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-2.5">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-right font-medium text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
