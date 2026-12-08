/**
 * Careers: option lists, labels and page copy. Shared by the public pages,
 * the apply form and the hiring panel (/bodhidesk).
 */

export const departments = [
  "Engineering",
  "Product",
  "Design",
  "Sales",
  "Marketing",
  "Customer Success",
  "Operations",
] as const;
export type Department = (typeof departments)[number];

export const employmentTypes = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
} as const;
export type EmploymentType = keyof typeof employmentTypes;

export const workModes = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" } as const;
export type WorkMode = keyof typeof workModes;

export const durationUnits = { weeks: "weeks", months: "months" } as const;
export type DurationUnit = keyof typeof durationUnits;

export const compPeriods = { hour: "an hour", month: "a month", year: "a year" } as const;
export type CompPeriod = keyof typeof compPeriods;

export const currencies = ["INR", "USD", "EUR", "GBP", "AED", "SGD"] as const;
export type Currency = (typeof currencies)[number];

export const educationLevels = {
  high_school: "High school",
  diploma: "Diploma",
  bachelors: "Bachelor's degree",
  masters: "Master's degree",
  certificate: "Professional certificate",
} as const;
export type EducationLevel = keyof typeof educationLevels;

export const noticePeriods = {
  immediate: "Immediately",
  "15_days": "Within 15 days",
  "30_days": "Within 30 days",
  "60_days": "Within 60 days",
  "90_days": "Within 90 days",
  more_than_90: "More than 90 days",
} as const;
export type NoticePeriod = keyof typeof noticePeriods;

/** Countries offered for job locations and remote hiring. */
export const countries = {
  IN: "India",
  AE: "United Arab Emirates",
  SG: "Singapore",
  GB: "United Kingdom",
  US: "United States",
} as const;
export type CountryCode = keyof typeof countries;

export const applicationStatuses = {
  new: { label: "New", tone: "primary" },
  shortlisted: { label: "Shortlisted", tone: "warning" },
  interview_scheduled: { label: "Interview scheduled", tone: "primary" },
  qualified: { label: "Qualified", tone: "success" },
  hired: { label: "Hired", tone: "success" },
  on_hold: { label: "On hold", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "outline" },
  rejected: { label: "Rejected", tone: "destructive" },
} as const;
export type ApplicationStatus = keyof typeof applicationStatuses;

export const jobStatuses = {
  draft: { label: "Draft", tone: "neutral" },
  open: { label: "Open", tone: "success" },
  closed: { label: "Closed", tone: "outline" },
} as const;
export type JobStatus = keyof typeof jobStatuses;

export const interviewModes = { video: "Video call", phone: "Phone call", in_person: "In person" } as const;
export type InterviewMode = keyof typeof interviewModes;

export const interviewOutcomes = {
  pending: "Pending",
  passed: "Passed",
  failed: "Did not pass",
  no_show: "No show",
  cancelled: "Cancelled",
} as const;
export type InterviewOutcome = keyof typeof interviewOutcomes;

/** Resume rules, shared by the form and the server. */
export const RESUME_MAX_BYTES = 3 * 1024 * 1024;
export const RESUME_MIN_BYTES = 1024;
export const RESUME_EXTENSIONS = ["pdf", "doc", "docx"] as const;

/** How long applications are kept after a role closes, in months. */
export const RETENTION_MONTHS = 12;

/** Public page copy. Neutral on purpose: edit freely. */
export const careersCopy = {
  title: "Careers at Bodhinox Connect",
  intro:
    "We build the WhatsApp and Instagram CRM that Indian businesses use to talk to their customers. If you like shipping useful software for real businesses, we would like to hear from you.",
  howWeHire: [
    { title: "Apply", body: "Send your details and resume for the role. It takes about five minutes." },
    { title: "Review", body: "Someone from the team reads every application and replies if there is a match." },
    { title: "Interviews", body: "Usually one to three conversations, by video or in person, depending on the role." },
    { title: "Offer", body: "We share the offer in writing and answer any questions before you decide." },
  ],
};
