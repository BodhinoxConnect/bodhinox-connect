/** The job form's editable values (strings until submit), shared by the server pages and the client form. */

type Loc = { city: string; region: string; country: string };

export type JobFormValues = {
  title: string;
  slug: string;
  department: string;
  employment_type: string;
  work_mode: string;
  locations: Loc[];
  remote_countries: string[];
  internship_paid: "" | "paid" | "unpaid";
  duration_value: string;
  duration_unit: string;
  experience_min_years: string;
  experience_max_years: string;
  comp_min: string;
  comp_max: string;
  comp_currency: string;
  comp_period: string;
  comp_visible: boolean;
  comp_note: string;
  openings: string;
  summary: string;
  description: string;
  responsibilities: string;
  requirements: string;
  nice_to_haves: string;
  skills: string;
  benefits: string;
  interview_process: string;
  education: string;
  education_level: string;
  work_schedule: string;
  application_deadline: string;
  start_date: string;
};

export const emptyJob: JobFormValues = {
  title: "",
  slug: "",
  department: "",
  employment_type: "full_time",
  work_mode: "onsite",
  locations: [{ city: "", region: "", country: "IN" }],
  remote_countries: ["IN"],
  internship_paid: "",
  duration_value: "",
  duration_unit: "",
  experience_min_years: "0",
  experience_max_years: "",
  comp_min: "",
  comp_max: "",
  comp_currency: "INR",
  comp_period: "",
  comp_visible: true,
  comp_note: "",
  openings: "1",
  summary: "",
  description: "",
  responsibilities: "",
  requirements: "",
  nice_to_haves: "",
  skills: "",
  benefits: "",
  interview_process: "",
  education: "",
  education_level: "",
  work_schedule: "",
  application_deadline: "",
  start_date: "",
};

type JobLike = {
  title: string;
  slug: string;
  department: string;
  employment_type: string;
  work_mode: string;
  locations: Loc[];
  remote_countries: string[];
  internship_paid: boolean | null;
  duration_value: number | null;
  duration_unit: string | null;
  experience_min_years: number;
  experience_max_years: number | null;
  comp_min: number | null;
  comp_max: number | null;
  comp_currency: string;
  comp_period: string | null;
  comp_visible: boolean;
  comp_note: string | null;
  openings: number;
  summary: string;
  description: string;
  responsibilities: string[];
  requirements: string[];
  nice_to_haves: string[];
  skills: string[];
  benefits: string[];
  interview_process: string[];
  education: string | null;
  education_level: string | null;
  work_schedule: string | null;
  application_deadline: string | null;
  start_date: string | null;
};

const s = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function jobToValues(j: JobLike): JobFormValues {
  return {
    title: j.title,
    slug: j.slug,
    department: j.department,
    employment_type: j.employment_type,
    work_mode: j.work_mode,
    locations: j.locations.length ? j.locations : emptyJob.locations,
    remote_countries: j.remote_countries.length ? j.remote_countries : emptyJob.remote_countries,
    internship_paid: j.internship_paid === null ? "" : j.internship_paid ? "paid" : "unpaid",
    duration_value: s(j.duration_value),
    duration_unit: s(j.duration_unit),
    experience_min_years: s(j.experience_min_years),
    experience_max_years: s(j.experience_max_years),
    comp_min: s(j.comp_min),
    comp_max: s(j.comp_max),
    comp_currency: j.comp_currency,
    comp_period: s(j.comp_period),
    comp_visible: j.comp_visible,
    comp_note: s(j.comp_note),
    openings: s(j.openings),
    summary: j.summary,
    description: j.description,
    responsibilities: j.responsibilities.join("\n"),
    requirements: j.requirements.join("\n"),
    nice_to_haves: j.nice_to_haves.join("\n"),
    skills: j.skills.join(", "),
    benefits: j.benefits.join("\n"),
    interview_process: j.interview_process.join("\n"),
    education: s(j.education),
    education_level: s(j.education_level),
    work_schedule: s(j.work_schedule),
    application_deadline: s(j.application_deadline),
    start_date: s(j.start_date),
  };
}
