"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { saveJob } from "@/lib/actions/jobs";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { describe, ErrorSummary, Field, Select, TextArea, TextInput } from "@/components/ui/form";
import {
  compPeriods,
  countries,
  currencies,
  departments,
  durationUnits,
  educationLevels,
  employmentTypes,
  workModes,
  type CountryCode,
} from "@/content/careers";
import type { JobInput } from "@/lib/careers/schemas";
import type { JobFormValues } from "@/lib/careers/job-form-values";

const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);
const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

function toInput(v: JobFormValues): JobInput {
  return {
    title: v.title,
    slug: v.slug,
    department: v.department as JobInput["department"],
    employment_type: v.employment_type as JobInput["employment_type"],
    work_mode: v.work_mode as JobInput["work_mode"],
    locations: v.locations.filter((l) => l.city || l.region) as JobInput["locations"],
    remote_countries: v.remote_countries as JobInput["remote_countries"],
    internship_paid: v.internship_paid === "" ? null : v.internship_paid === "paid",
    duration_value: orNull(v.duration_value),
    duration_unit: (orNull(v.duration_unit) as JobInput["duration_unit"]) ?? null,
    experience_min_years: orNull(v.experience_min_years),
    experience_max_years: orNull(v.experience_max_years),
    comp_min: orNull(v.comp_min),
    comp_max: orNull(v.comp_max),
    comp_currency: v.comp_currency as JobInput["comp_currency"],
    comp_period: (orNull(v.comp_period) as JobInput["comp_period"]) ?? null,
    comp_visible: v.comp_visible,
    comp_note: v.comp_note,
    openings: orNull(v.openings),
    summary: v.summary,
    description: v.description,
    responsibilities: lines(v.responsibilities),
    requirements: lines(v.requirements),
    nice_to_haves: lines(v.nice_to_haves),
    skills: v.skills.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
    benefits: lines(v.benefits),
    interview_process: lines(v.interview_process),
    education: v.education,
    education_level: (orNull(v.education_level) as JobInput["education_level"]) ?? null,
    work_schedule: v.work_schedule,
    application_deadline: orNull(v.application_deadline),
    start_date: orNull(v.start_date),
  };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

const ORDER = [
  "title", "slug", "department", "employment_type", "work_mode", "locations", "remote_countries", "internship_paid",
  "duration_value", "duration_unit", "experience_min_years", "experience_max_years", "comp_min", "comp_max", "comp_period",
  "comp_note", "openings", "summary", "description", "responsibilities", "requirements", "nice_to_haves", "skills",
  "benefits", "interview_process", "education", "education_level", "work_schedule", "application_deadline", "start_date",
];

const fid = (name: string) => `job-${name.replace(/_/g, "-")}`;

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-card border border-border bg-card p-5 sm:p-6">
      <legend className="sr-only">{title}</legend>
      <h2 className="text-body font-semibold">{title}</h2>
      {hint ? <p className="mt-1 text-small text-muted-foreground">{hint}</p> : null}
      <div className="mt-5 grid gap-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function JobForm({
  id,
  initial,
  status,
  slugLocked,
}: {
  id: string | null;
  initial: JobFormValues;
  status: "draft" | "open" | "closed";
  slugLocked: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<JobFormValues>(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof JobFormValues>(k: K, value: JobFormValues[K]) => setV((p) => ({ ...p, [k]: value }));
  const err = (k: string) => errors[k] ?? null;
  const a = (k: string, hint?: unknown) => ({ id: fid(k), ...describe(fid(k), { hint, error: err(k) }) });

  const intern = v.employment_type === "internship";
  const unpaid = intern && v.internship_paid === "unpaid";
  const showDuration = intern || v.employment_type === "contract";
  const remote = v.work_mode === "remote";

  function submit(publish: boolean) {
    setMessage(null);
    start(async () => {
      const res = await saveJob(id, toInput(v), publish);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setMessage(res.message);
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      setErrors({});
      router.push(`/bodhidesk/jobs/${res.id}?saved=${publish ? "published" : "1"}`);
      router.refresh();
    });
  }

  const publishLabel = status === "open" ? "Save and keep open" : status === "closed" ? "Save and reopen" : "Publish";

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        // Enter in a field never publishes by accident: drafts save, live jobs save as they are.
        submit(status !== "draft");
      }}
      className="space-y-6"
    >
      {message && Object.keys(errors).length === 0 ? (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-control border border-destructive px-4 py-3 text-small text-destructive">
          {message}
        </div>
      ) : (
        <ErrorSummary errors={errors} idFor={fid} summaryRef={summaryRef} order={ORDER} />
      )}

      <Section title="The role">
        <Field id={fid("title")} label="Job title" required error={err("title")} className="sm:col-span-2">
          <TextInput
            {...a("title")}
            value={v.title}
            maxLength={100}
            error={err("title")}
            onChange={(e) => {
              const title = e.target.value;
              setV((p) => ({ ...p, title, slug: slugTouched || slugLocked ? p.slug : slugify(title) }));
            }}
          />
        </Field>
        <Field
          id={fid("slug")}
          label="Page address"
          required
          hint={slugLocked ? "Fixed once a job is published, so shared links keep working." : "bodhinoxconnect.in/careers/…"}
          error={err("slug")}
          className="sm:col-span-2"
        >
          <TextInput
            {...a("slug", true)}
            value={v.slug}
            readOnly={slugLocked}
            maxLength={80}
            error={err("slug")}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value.toLowerCase());
            }}
          />
        </Field>
        <Field id={fid("department")} label="Department" required error={err("department")}>
          <Select {...a("department")} value={v.department} error={err("department")} onChange={(e) => set("department", e.target.value)}>
            <option value="">Choose…</option>
            {departments.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </Field>
        <Field id={fid("openings")} label="Openings" error={err("openings")}>
          <TextInput {...a("openings")} type="number" min={1} max={500} value={v.openings} error={err("openings")} onChange={(e) => set("openings", e.target.value)} />
        </Field>
        <Field id={fid("employment_type")} label="Employment type" required error={err("employment_type")}>
          <Select
            {...a("employment_type")}
            value={v.employment_type}
            error={err("employment_type")}
            onChange={(e) => {
              const t = e.target.value;
              setV((p) => ({
                ...p,
                employment_type: t,
                ...(t === "full_time" || t === "part_time" ? { duration_value: "", duration_unit: "" } : {}),
                ...(t !== "internship" ? { internship_paid: "" as const } : {}),
              }));
            }}
          >
            {Object.entries(employmentTypes).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {intern ? (
          <Field id={fid("internship_paid")} label="Internship pay" required error={err("internship_paid")}>
            <Select
              {...a("internship_paid")}
              value={v.internship_paid}
              error={err("internship_paid")}
              onChange={(e) => set("internship_paid", e.target.value as JobFormValues["internship_paid"])}
            >
              <option value="">Choose…</option>
              <option value="paid">Paid (stipend)</option>
              <option value="unpaid">Unpaid</option>
            </Select>
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        {showDuration ? (
          <>
            <Field id={fid("duration_value")} label="Duration" required={intern} optional={!intern} error={err("duration_value")}>
              <TextInput
                {...a("duration_value")}
                type="number"
                min={1}
                max={104}
                value={v.duration_value}
                error={err("duration_value")}
                onChange={(e) => set("duration_value", e.target.value)}
              />
            </Field>
            <Field id={fid("duration_unit")} label="Unit" error={err("duration_unit")}>
              <Select {...a("duration_unit")} value={v.duration_unit} error={err("duration_unit")} onChange={(e) => set("duration_unit", e.target.value)}>
                <option value="">Choose…</option>
                {Object.keys(durationUnits).map((k) => (
                  <option key={k} value={k}>
                    {k[0].toUpperCase() + k.slice(1)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : null}
        <Field id={fid("experience_min_years")} label="Experience from (years)" error={err("experience_min_years")}>
          <TextInput
            {...a("experience_min_years")}
            type="number"
            min={0}
            max={40}
            step={0.5}
            value={v.experience_min_years}
            error={err("experience_min_years")}
            onChange={(e) => set("experience_min_years", e.target.value)}
          />
        </Field>
        <Field id={fid("experience_max_years")} label="Experience up to (years)" optional error={err("experience_max_years")}>
          <TextInput
            {...a("experience_max_years")}
            type="number"
            min={0}
            max={50}
            step={0.5}
            value={v.experience_max_years}
            error={err("experience_max_years")}
            onChange={(e) => set("experience_max_years", e.target.value)}
          />
        </Field>
      </Section>

      <Section title="Where">
        <Field id={fid("work_mode")} label="Work mode" required error={err("work_mode")} className="sm:col-span-2">
          <Select {...a("work_mode")} value={v.work_mode} error={err("work_mode")} onChange={(e) => set("work_mode", e.target.value)}>
            {Object.entries(workModes).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {remote ? (
          <fieldset id={fid("remote_countries")} tabIndex={-1} className="sm:col-span-2">
            <legend className="text-small font-semibold">Hires may live in</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {(Object.entries(countries) as [CountryCode, string][]).map(([code, name]) => (
                <label key={code} className="flex items-center gap-2 text-small">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-primary)]"
                    checked={v.remote_countries.includes(code)}
                    onChange={(e) =>
                      set("remote_countries", e.target.checked ? [...v.remote_countries, code] : v.remote_countries.filter((c) => c !== code))
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
            {err("remote_countries") ? <p className="mt-1.5 text-small text-destructive">{err("remote_countries")}</p> : null}
          </fieldset>
        ) : (
          <div id={fid("locations")} tabIndex={-1} className="space-y-3 sm:col-span-2">
            <p className="text-small font-semibold">Office locations</p>
            {v.locations.map((l, i) => (
              <div key={i} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                {(["city", "region"] as const).map((k) => (
                  <TextInput
                    key={k}
                    aria-label={`${k === "city" ? "City" : "State or region"}, location ${i + 1}`}
                    placeholder={k === "city" ? "City" : "State or region"}
                    value={l[k]}
                    maxLength={60}
                    onChange={(e) => set("locations", v.locations.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                  />
                ))}
                <Select
                  aria-label={`Country, location ${i + 1}`}
                  value={l.country}
                  onChange={(e) => set("locations", v.locations.map((x, j) => (j === i ? { ...x, country: e.target.value } : x)))}
                >
                  {Object.entries(countries).map(([c, n]) => (
                    <option key={c} value={c}>
                      {n}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                  onClick={() => set("locations", v.locations.filter((_, j) => j !== i))}
                  aria-label={`Remove location ${i + 1}`}
                >
                  Remove
                </button>
              </div>
            ))}
            {v.locations.length < 5 ? (
              <button
                type="button"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
                onClick={() => set("locations", [...v.locations, { city: "", region: "", country: "IN" }])}
              >
                Add a location
              </button>
            ) : null}
            {err("locations") ? <p className="text-small text-destructive">{err("locations")}</p> : null}
          </div>
        )}
        <Field id={fid("work_schedule")} label="Working hours" optional hint="For example: Mon to Fri, 10 am to 7 pm IST" error={err("work_schedule")} className="sm:col-span-2">
          <TextInput {...a("work_schedule", true)} value={v.work_schedule} maxLength={120} error={err("work_schedule")} onChange={(e) => set("work_schedule", e.target.value)} />
        </Field>
      </Section>

      <Section title="Pay" hint={unpaid ? "Unpaid internships have no stipend." : "Leave both amounts empty to show no pay range."}>
        {!unpaid ? (
          <>
            <Field id={fid("comp_min")} label={intern ? "Stipend from" : "Pay from"} optional error={err("comp_min")}>
              <TextInput {...a("comp_min")} type="number" min={0} value={v.comp_min} error={err("comp_min")} onChange={(e) => set("comp_min", e.target.value)} />
            </Field>
            <Field id={fid("comp_max")} label={intern ? "Stipend up to" : "Pay up to"} optional error={err("comp_max")}>
              <TextInput {...a("comp_max")} type="number" min={0} value={v.comp_max} error={err("comp_max")} onChange={(e) => set("comp_max", e.target.value)} />
            </Field>
            <Field id={fid("comp_currency")} label="Currency">
              <Select id={fid("comp_currency")} value={v.comp_currency} onChange={(e) => set("comp_currency", e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field id={fid("comp_period")} label="Per" error={err("comp_period")}>
              <Select {...a("comp_period")} value={v.comp_period} error={err("comp_period")} onChange={(e) => set("comp_period", e.target.value)}>
                <option value="">Choose…</option>
                {Object.entries(compPeriods).map(([k]) => (
                  <option key={k} value={k}>
                    {k[0].toUpperCase() + k.slice(1)}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-small sm:col-span-2">
              <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={v.comp_visible} onChange={(e) => set("comp_visible", e.target.checked)} />
              Show the pay range on the careers page
            </label>
          </>
        ) : null}
        <Field id={fid("comp_note")} label="Pay note" optional hint="For example: plus performance bonus" error={err("comp_note")} className="sm:col-span-2">
          <TextInput {...a("comp_note", true)} value={v.comp_note} maxLength={120} error={err("comp_note")} onChange={(e) => set("comp_note", e.target.value)} />
        </Field>
      </Section>

      <Section title="Description" hint="For lists, put one item on each line.">
        <Field id={fid("summary")} label="Summary" required hint="One paragraph, 50 to 300 characters. Shown on the job list and in search results." error={err("summary")} className="sm:col-span-2">
          <TextArea {...a("summary", true)} rows={3} maxLength={300} value={v.summary} error={err("summary")} onChange={(e) => set("summary", e.target.value.replace(/\n/g, " "))} />
          <p className="mt-1 text-right text-micro text-muted-foreground">{v.summary.trim().length} / 300</p>
        </Field>
        <Field
          id={fid("description")}
          label="About the role"
          required
          hint="Blank lines start a new paragraph. Lines starting with “- ” become a list. **bold** works."
          error={err("description")}
          className="sm:col-span-2"
        >
          <TextArea {...a("description", true)} rows={10} maxLength={10000} value={v.description} error={err("description")} onChange={(e) => set("description", e.target.value)} />
        </Field>
        {(
          [
            ["responsibilities", "What you will do", true],
            ["requirements", "What we are looking for", true],
            ["nice_to_haves", "Nice to have", false],
            ["benefits", "Benefits", false],
            ["interview_process", "Hiring process", false],
          ] as const
        ).map(([k, label, req]) => (
          <Field key={k} id={fid(k)} label={label} required={req} optional={!req} error={err(k)} className="sm:col-span-2">
            <TextArea {...a(k)} rows={5} value={v[k]} error={err(k)} onChange={(e) => set(k, e.target.value)} />
          </Field>
        ))}
        <Field id={fid("skills")} label="Skills" optional hint="Separate with commas." error={err("skills")} className="sm:col-span-2">
          <TextInput {...a("skills", true)} value={v.skills} error={err("skills")} onChange={(e) => set("skills", e.target.value)} />
        </Field>
        <Field id={fid("education_level")} label="Minimum education" optional error={err("education_level")}>
          <Select {...a("education_level")} value={v.education_level} error={err("education_level")} onChange={(e) => set("education_level", e.target.value)}>
            <option value="">Not required</option>
            {Object.entries(educationLevels).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field id={fid("education")} label="Education details" optional error={err("education")}>
          <TextInput {...a("education")} value={v.education} maxLength={200} error={err("education")} onChange={(e) => set("education", e.target.value)} />
        </Field>
      </Section>

      <Section title="Dates">
        <Field id={fid("application_deadline")} label="Apply by" optional hint="Applications close at the end of this day, IST." error={err("application_deadline")}>
          <TextInput
            {...a("application_deadline", true)}
            type="date"
            value={v.application_deadline}
            error={err("application_deadline")}
            onChange={(e) => set("application_deadline", e.target.value)}
          />
        </Field>
        <Field id={fid("start_date")} label="Start date" optional error={err("start_date")}>
          <TextInput {...a("start_date")} type="date" value={v.start_date} error={err("start_date")} onChange={(e) => set("start_date", e.target.value)} />
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {status === "draft" ? (
          <button type="button" disabled={pending} className={buttonClasses({ variant: "secondary", size: "sm" })} onClick={() => submit(false)}>
            {pending ? "Saving…" : "Save draft"}
          </button>
        ) : null}
        <button type="button" disabled={pending} className={cx(buttonClasses({ variant: "primary", size: "sm" }))} onClick={() => submit(true)}>
          {pending ? "Saving…" : publishLabel}
        </button>
      </div>
    </form>
  );
}
