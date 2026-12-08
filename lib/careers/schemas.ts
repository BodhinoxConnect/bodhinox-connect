import { z } from "zod";
import {
  compPeriods,
  countries,
  currencies,
  departments,
  durationUnits,
  educationLevels,
  employmentTypes,
  noticePeriods,
  workModes,
} from "@/content/careers";

/**
 * One schema per form, used in the browser for instant feedback and again on
 * the server as the authority. Strings are trimmed; empty optional strings
 * become null.
 */

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => !CONTROL.test(v), `${label} contains characters that are not allowed.`)
    .refine((v) => v.length >= min, min <= 1 ? `Enter ${label.toLowerCase()}.` : `${label} needs at least ${min} characters.`)
    .refine((v) => v.length <= max, `${label} can be at most ${max.toLocaleString("en-IN")} characters.`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => !CONTROL.test(v), `${label} contains characters that are not allowed.`)
    .refine((v) => v.length <= max, `${label} can be at most ${max.toLocaleString("en-IN")} characters.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const optionalNumber = (min: number, max: number, label: string, int = false) =>
  z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v === undefined || v === null || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
        ctx.addIssue({ code: "custom", message: `${label} must be ${int ? "a whole number " : ""}from ${min} to ${max.toLocaleString("en-IN")}.` });
        return z.NEVER;
      }
      return n;
    });

const isoDate = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date." });
      return z.NEVER;
    }
    return v;
  });

const listItems = (label: string, minLen = 3, maxLen = 300, maxItems = 20) =>
  z
    .array(z.string())
    .default([])
    .transform((items) => items.map((s) => s.trim()).filter(Boolean))
    .refine((items) => items.length <= maxItems, `${label}: at most ${maxItems} items.`)
    .refine(
      (items) => items.every((s) => s.length >= minLen && s.length <= maxLen && !CONTROL.test(s)),
      `${label}: each line needs ${minLen} to ${maxLen} characters.`,
    );

export const locationSchema = z.object({
  city: text(2, 60, "City"),
  region: text(2, 60, "State or region"),
  country: z.enum(keys(countries), { message: "Choose a country." }),
});

/** Fields an admin can save. Draft-level rules; publishing adds publishProblems(). */
export const jobSchema = z
  .object({
    title: text(3, 100, "Title"),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens.")
      .min(3, "The URL name needs at least 3 characters.")
      .max(80, "The URL name can be at most 80 characters."),
    department: z.enum(departments, { message: "Choose a department." }),
    employment_type: z.enum(keys(employmentTypes), { message: "Choose an employment type." }),
    work_mode: z.enum(keys(workModes), { message: "Choose a work mode." }),
    locations: z.array(locationSchema).max(5, "At most 5 locations.").default([]),
    remote_countries: z.array(z.enum(keys(countries))).max(10).default([]),
    internship_paid: z.boolean().nullable().default(null),
    duration_value: optionalNumber(1, 104, "Duration", true),
    duration_unit: z.enum(keys(durationUnits)).nullable().default(null),
    experience_min_years: optionalNumber(0, 40, "Minimum experience").transform((v) => v ?? 0),
    experience_max_years: optionalNumber(0, 50, "Maximum experience"),
    comp_min: optionalNumber(0, 100_000_000, "Minimum pay", true),
    comp_max: optionalNumber(0, 100_000_000, "Maximum pay", true),
    comp_currency: z.enum(currencies).default("INR"),
    comp_period: z.enum(keys(compPeriods)).nullable().default(null),
    comp_visible: z.boolean().default(true),
    comp_note: optionalText(120, "Pay note"),
    openings: optionalNumber(1, 500, "Openings", true).transform((v) => v ?? 1),
    summary: text(50, 300, "Summary").refine((v) => !/\n/.test(v), "Keep the summary to one paragraph."),
    description: text(1, 10_000, "Description"),
    responsibilities: listItems("Responsibilities"),
    requirements: listItems("Requirements"),
    nice_to_haves: listItems("Nice to have"),
    skills: listItems("Skills", 1, 40).transform((items) => {
      const seen = new Set<string>();
      return items.filter((s) => (seen.has(s.toLowerCase()) ? false : (seen.add(s.toLowerCase()), true)));
    }),
    benefits: listItems("Benefits"),
    interview_process: listItems("Hiring process"),
    education: optionalText(200, "Education"),
    education_level: z.enum(keys(educationLevels)).nullable().default(null),
    work_schedule: optionalText(120, "Work schedule"),
    application_deadline: isoDate,
    start_date: isoDate,
  })
  .superRefine((j, ctx) => {
    const add = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const intern = j.employment_type === "internship";
    if (intern && j.internship_paid === null) add("internship_paid", "Choose paid or unpaid.");
    if (intern && j.duration_value === null) add("duration_value", "Enter how long the internship lasts.");
    if ((j.employment_type === "full_time" || j.employment_type === "part_time") && j.duration_value !== null)
      add("duration_value", "Duration is only for internships and contracts.");
    if ((j.duration_value === null) !== (j.duration_unit === null)) add("duration_unit", "Choose weeks or months.");
    if (j.duration_unit === "months" && j.duration_value !== null && j.duration_value > 36)
      add("duration_value", "At most 36 months.");
    if (j.experience_max_years !== null && j.experience_max_years < j.experience_min_years)
      add("experience_max_years", "Maximum experience must be at least the minimum.");
    if (j.comp_min !== null && j.comp_max !== null && j.comp_max < j.comp_min)
      add("comp_max", "Maximum pay must be at least the minimum.");
    if ((j.comp_min !== null || j.comp_max !== null) && j.comp_period === null)
      add("comp_period", "Choose whether pay is per hour, month or year.");
    if (intern && j.internship_paid === false && (j.comp_min !== null || j.comp_max !== null))
      add("comp_min", "An unpaid internship cannot have a stipend.");
  })
  .transform((j) => ({
    ...j,
    // Clean up fields that do not apply, so the database checks always pass.
    internship_paid: j.employment_type === "internship" ? j.internship_paid : null,
    comp_min: j.employment_type === "internship" && j.internship_paid === false ? null : j.comp_min,
    comp_max: j.employment_type === "internship" && j.internship_paid === false ? null : j.comp_max,
    comp_period:
      j.comp_min === null && j.comp_max === null ? null : j.comp_period,
    locations: j.work_mode === "remote" ? [] : j.locations,
    remote_countries: j.work_mode === "remote" ? j.remote_countries : [],
  }));

export type JobInput = z.input<typeof jobSchema>;
export type JobData = z.output<typeof jobSchema>;

/** Extra rules a job must meet before it is published. Returns field errors. */
export function publishProblems(j: JobData, todayIst: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (j.description.length < 100) e.description = "The description needs at least 100 characters to publish.";
  if (j.responsibilities.length < 1) e.responsibilities = "Add at least one responsibility to publish.";
  if (j.requirements.length < 1) e.requirements = "Add at least one requirement to publish.";
  if (j.work_mode !== "remote" && j.locations.length < 1) e.locations = "Add at least one location to publish.";
  if (j.work_mode === "remote" && j.remote_countries.length < 1)
    e.remote_countries = "Choose at least one country remote hires may live in.";
  if (j.application_deadline && j.application_deadline < todayIst)
    e.application_deadline = "The deadline is in the past.";
  return e;
}

/* ---------------------------------------------------------------- apply */

const PHONE = /^[\d\s()+-]+$/;

export const applicationSchema = z.object({
  jobId: z.string().uuid("This role could not be found."),
  full_name: text(2, 80, "Full name"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email can be at most 254 characters.")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Enter an email address like name@example.com."),
  phone: z
    .string()
    .trim()
    .refine((v) => {
      const digits = v.replace(/\D/g, "").length;
      return PHONE.test(v) && digits >= 10 && digits <= 15;
    }, "Enter a phone number with 10 to 15 digits, including the country code."),
  current_location: text(2, 80, "Current city"),
  current_title: optionalText(80, "Current role"),
  current_company: optionalText(80, "Current company"),
  experience_years: z
    .union([z.number(), z.string()])
    .transform((v, ctx) => {
      const n = typeof v === "number" ? v : v.trim() === "" ? NaN : Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 50 || Math.round(n * 2) !== n * 2) {
        ctx.addIssue({ code: "custom", message: "Enter your experience in years, from 0 to 50 (halves are fine)." });
        return z.NEVER;
      }
      return n;
    }),
  notice_period: z.enum(keys(noticePeriods), { message: "Choose when you could start." }),
  expected_salary: optionalText(60, "Expected salary"),
  linkedin_url: optionalText(300, "LinkedIn URL").refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return u.protocol === "https:" && (u.hostname === "linkedin.com" || u.hostname.endsWith(".linkedin.com"));
    } catch {
      return false;
    }
  }, "Enter a LinkedIn profile link starting with https://"),
  portfolio_url: optionalText(300, "Portfolio URL").refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter a link starting with https://"),
  cover_note: optionalText(2000, "Cover note"),
  consent: z.literal(true, { message: "Tick the box so we can use your details for this application." }),
});

export type ApplicationInput = z.input<typeof applicationSchema>;
export type ApplicationData = z.output<typeof applicationSchema>;

/** Flattens zod issues to { field: firstMessage }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
