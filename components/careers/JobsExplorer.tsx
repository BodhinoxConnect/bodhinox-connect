"use client";

import { Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { site } from "@/content/site";
import { employmentTypes, workModes } from "@/content/careers";
import { cx } from "@/components/ui/cx";
import { inputClass } from "@/components/ui/form";
import { buttonClasses } from "@/components/ui/Button";
import type { Job } from "@/lib/server/jobs";
import { JobCard } from "./JobCard";

type Filters = { q: string; department: string; type: string; mode: string; location: string };
const EMPTY: Filters = { q: "", department: "", type: "", mode: "", location: "" };
const KEYS = Object.keys(EMPTY) as (keyof Filters)[];

function cityList(job: Job): string[] {
  return job.work_mode === "remote" ? ["Remote"] : job.locations.map((l) => l.city);
}

/**
 * Filters and search over the open roles. The full list is server HTML, so it
 * works without JavaScript; filters live in the URL so a link keeps them.
 */
export function JobsExplorer({ jobs }: { jobs: Job[] }) {
  const uid = useId();
  const [f, setF] = useState<Filters>(EMPTY);

  // Read filters from the URL once, after hydration.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = { ...EMPTY };
    for (const k of KEYS) next[k] = params.get(k) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL after hydration
    if (KEYS.some((k) => next[k])) setF(next);
  }, []);

  function update(k: keyof Filters, v: string) {
    const next = { ...f, [k]: v };
    setF(next);
    const params = new URLSearchParams();
    for (const key of KEYS) if (next[key]) params.set(key, next[key]);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }

  const options = useMemo(
    () => ({
      department: [...new Set(jobs.map((j) => j.department))].sort(),
      type: [...new Set(jobs.map((j) => j.employment_type))],
      mode: [...new Set(jobs.map((j) => j.work_mode))],
      location: [...new Set(jobs.flatMap(cityList))].sort(),
    }),
    [jobs],
  );

  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return jobs.filter(
      (j) =>
        (!q || j.title.toLowerCase().includes(q) || j.skills.some((s) => s.toLowerCase().includes(q)) || j.department.toLowerCase().includes(q)) &&
        (!f.department || j.department === f.department) &&
        (!f.type || j.employment_type === f.type) &&
        (!f.mode || j.work_mode === f.mode) &&
        (!f.location || cityList(j).includes(f.location)),
    );
  }, [jobs, f]);

  const active = KEYS.some((k) => f[k]);
  const select = cx(inputClass, "h-11 border-input py-2 text-small");

  if (jobs.length === 0) {
    return (
      <div className="rounded-card border border-border bg-card px-6 py-12 text-center">
        <p className="text-h3">No open roles right now</p>
        <p className="mx-auto mt-2 max-w-md text-body text-muted-foreground">
          We are not hiring for a specific role at the moment. You are welcome to write to{" "}
          <a href={site.mailto} className="text-primary underline underline-offset-4">
            {site.email}
          </a>{" "}
          with your resume.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="rounded-card border border-border bg-card p-4" role="search">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
          <div className="relative">
            <label htmlFor={`${uid}-q`} className="sr-only">
              Search roles
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              id={`${uid}-q`}
              type="search"
              placeholder="Search by title or skill"
              value={f.q}
              onChange={(e) => update("q", e.target.value)}
              className={cx(inputClass, "h-11 border-input py-2 pl-10 text-small")}
            />
          </div>
          <label className="sr-only" htmlFor={`${uid}-department`}>
            Department
          </label>
          <select id={`${uid}-department`} value={f.department} onChange={(e) => update("department", e.target.value)} className={select}>
            <option value="">All departments</option>
            {options.department.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`${uid}-type`}>
            Employment type
          </label>
          <select id={`${uid}-type`} value={f.type} onChange={(e) => update("type", e.target.value)} className={select}>
            <option value="">All types</option>
            {options.type.map((t) => (
              <option key={t} value={t}>
                {employmentTypes[t]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`${uid}-mode`}>
            Work mode
          </label>
          <select id={`${uid}-mode`} value={f.mode} onChange={(e) => update("mode", e.target.value)} className={select}>
            <option value="">Any work mode</option>
            {options.mode.map((m) => (
              <option key={m} value={m}>
                {workModes[m]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`${uid}-location`}>
            Location
          </label>
          <select id={`${uid}-location`} value={f.location} onChange={(e) => update("location", e.target.value)} className={select}>
            <option value="">All locations</option>
            {options.location.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-small text-muted-foreground">
          {shown.length === jobs.length
            ? `${jobs.length} open ${jobs.length === 1 ? "role" : "roles"}`
            : `${shown.length} of ${jobs.length} roles match`}
        </p>
        {active ? (
          <button type="button" onClick={() => {
            setF(EMPTY);
            window.history.replaceState(null, "", window.location.pathname);
          }} className={buttonClasses({ variant: "ghost", size: "sm" })}>
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        ) : null}
      </div>

      {shown.length ? (
        <ul className="mt-4 grid gap-4 lg:grid-cols-2">
          {shown.map((j) => (
            <li key={j.id}>
              <JobCard job={j} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-card border border-border bg-card px-6 py-10 text-center">
          <p className="text-h3">No roles match these filters</p>
          <button
            type="button"
            onClick={() => {
              setF(EMPTY);
              window.history.replaceState(null, "", window.location.pathname);
            }}
            className={cx(buttonClasses({ variant: "secondary", size: "md" }), "mt-4")}
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
