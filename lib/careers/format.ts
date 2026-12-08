import {
  compPeriods,
  countries,
  employmentTypes,
  workModes,
  type CompPeriod,
  type EmploymentType,
  type WorkMode,
} from "@/content/careers";

export type JobLocation = { city: string; region: string; country: string };

/** Everything the formatters need about a job's pay and shape. */
export type JobShape = {
  employment_type: EmploymentType;
  work_mode: WorkMode;
  locations: JobLocation[];
  remote_countries: string[];
  internship_paid: boolean | null;
  duration_value: number | null;
  duration_unit: "weeks" | "months" | null;
  experience_min_years: number;
  experience_max_years: number | null;
  comp_min: number | null;
  comp_max: number | null;
  comp_currency: string;
  comp_period: CompPeriod | null;
  comp_visible: boolean;
  comp_note: string | null;
};

const TZ = "Asia/Kolkata";

export function money(amount: number, currency: string): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** "₹6,00,000 to ₹9,00,000 a year", "₹15,000 a month (stipend)", "Unpaid internship", or null when hidden/unset. */
export function formatPay(j: JobShape): string | null {
  const intern = j.employment_type === "internship";
  if (intern && j.internship_paid === false) return "Unpaid internship";
  if (!j.comp_visible) return null;
  if (j.comp_min === null && j.comp_max === null) return intern ? "Paid internship" : null;
  const period = j.comp_period ? ` ${compPeriods[j.comp_period]}` : "";
  const range =
    j.comp_min !== null && j.comp_max !== null && j.comp_max !== j.comp_min
      ? `${money(j.comp_min, j.comp_currency)} to ${money(j.comp_max, j.comp_currency)}`
      : j.comp_min !== null
        ? `${j.comp_max === null ? "From " : ""}${money(j.comp_min, j.comp_currency)}`
        : `Up to ${money(j.comp_max as number, j.comp_currency)}`;
  return `${range}${period}${intern ? " (stipend)" : ""}`;
}

export function formatExperience(min: number, max: number | null): string {
  const yrs = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)} ${n === 1 ? "year" : "years"}`;
  if (max !== null && max > min) return min === 0 ? `Up to ${yrs(max)}` : `${min} to ${yrs(max)}`;
  if (min === 0) return "Freshers welcome";
  return `${yrs(min)}+`;
}

export function formatDuration(value: number | null, unit: "weeks" | "months" | null): string | null {
  if (value === null || unit === null) return null;
  const singular = unit === "weeks" ? "week" : "month";
  return `${value} ${value === 1 ? singular : unit}`;
}

export function formatLocations(j: Pick<JobShape, "work_mode" | "locations" | "remote_countries">): string {
  if (j.work_mode === "remote") {
    const names = j.remote_countries.map((c) => countries[c as keyof typeof countries] ?? c);
    return names.length ? `Remote (${names.join(", ")})` : "Remote";
  }
  const places = j.locations.map((l) => l.city).join(", ");
  return j.work_mode === "hybrid" ? `${places} (hybrid)` : places;
}

export function employmentLabel(j: Pick<JobShape, "employment_type" | "internship_paid">): string {
  if (j.employment_type === "internship") {
    if (j.internship_paid === true) return "Paid internship";
    if (j.internship_paid === false) return "Unpaid internship";
  }
  return employmentTypes[j.employment_type];
}

export const workModeLabel = (m: WorkMode) => workModes[m];

/** "8 Dec 2026" in IST. Accepts a Date, an ISO string or a YYYY-MM-DD date. */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+05:30`) : new Date(value);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(d);
}

/** "8 Dec 2026, 3:30 pm" in IST. */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: TZ,
  }).format(new Date(value));
}

/** Today's date in IST as YYYY-MM-DD. */
export function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** A Date as "YYYY-MM-DDTHH:mm" in IST, for datetime-local inputs. */
export function toIstInput(value: Date | string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** "YYYY-MM-DDTHH:mm" entered in IST -> Date. */
export function fromIstInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(`${value}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** "Priya-Sharma" from a name, for file names. */
export function fileSafeName(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[^A-Za-z0-9 -]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 60) || "Candidate"
  );
}
