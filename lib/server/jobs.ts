import "server-only";
import type { ApplicationStatus, JobStatus } from "@/content/careers";
import type { JobShape } from "@/lib/careers/format";
import { todayIst } from "@/lib/careers/format";
import { publishProblems, type JobData } from "@/lib/careers/schemas";
import type { Admin } from "./auth";
import { audit } from "./audit";
import { asSql, db, isUniqueViolation, type Q } from "./db";
import type { Sql } from "postgres";
import { isBuildPhase, isDbConfigured } from "./env";
import { deleteObjects, listKeys } from "./storage";

/* ----------------------------------------------------------------- types */

export type Job = JobShape & {
  id: string;
  job_code: string;
  slug: string;
  status: JobStatus;
  title: string;
  department: string;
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
  posted_at: Date | null;
  closed_at: Date | null;
  updated_at: Date;
  accepting: boolean;
};

export type AdminJobRow = Pick<
  Job,
  "id" | "job_code" | "slug" | "status" | "title" | "department" | "employment_type" | "internship_paid" | "posted_at" | "application_deadline" | "accepting"
> & { applications: number; new_applications: number };

/* ------------------------------------------------------------- SQL bits */

/** A job takes applications while open and not past its deadline (IST). Shared by every query. */
function accepting(q: Q) {
  const sql = asSql(q);
  return sql`(j.status = 'open' AND (j.application_deadline IS NULL OR j.application_deadline >= (now() AT TIME ZONE 'Asia/Kolkata')::date))`;
}

function cols(q: Q) {
  const sql = asSql(q);
  return sql`
    j.id, j.job_code, j.slug, j.status, j.title, j.department, j.employment_type, j.work_mode,
    j.locations, j.remote_countries, j.internship_paid, j.duration_value, j.duration_unit,
    j.experience_min_years::float8 AS experience_min_years, j.experience_max_years::float8 AS experience_max_years,
    j.comp_min, j.comp_max, trim(j.comp_currency) AS comp_currency, j.comp_period, j.comp_visible, j.comp_note,
    j.openings, j.summary, j.description, j.responsibilities, j.requirements, j.nice_to_haves, j.skills,
    j.benefits, j.interview_process, j.education, j.education_level, j.work_schedule,
    to_char(j.application_deadline, 'YYYY-MM-DD') AS application_deadline,
    to_char(j.start_date, 'YYYY-MM-DD') AS start_date,
    j.posted_at, j.closed_at, j.updated_at, ${accepting(sql)} AS accepting`;
}

/** Public loaders never fail a build: no DB, or a DB error during `next build`, means "nothing yet". */
async function publicQuery<T>(fallback: T, run: () => Promise<T>): Promise<T> {
  if (!isDbConfigured()) return fallback;
  try {
    return await run();
  } catch (err) {
    if (isBuildPhase) {
      console.error("[careers] database unavailable during build:", err instanceof Error ? err.message : err);
      return fallback;
    }
    throw err;
  }
}

/* -------------------------------------------------------------- public */

export function getOpenJobs(): Promise<Job[]> {
  return publicQuery([], async () => {
    const sql = db();
    return (await sql`SELECT ${cols(sql)} FROM jobs j WHERE ${accepting(sql)} ORDER BY j.posted_at DESC`) as unknown as Job[];
  });
}

/** Open or closed jobs by slug; drafts and unknown slugs are null. */
export function getPublicJobBySlug(slug: string): Promise<Job | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return Promise.resolve(null);
  return publicQuery(null, async () => {
    const sql = db();
    const [row] = await sql`SELECT ${cols(sql)} FROM jobs j WHERE j.slug = ${slug} AND j.status <> 'draft'`;
    return (row as unknown as Job) ?? null;
  });
}

export function getSitemapJobs(): Promise<{ slug: string; updated_at: Date }[]> {
  return publicQuery([], async () => {
    const sql = db();
    return (await sql`SELECT j.slug, j.updated_at FROM jobs j WHERE ${accepting(sql)} ORDER BY j.posted_at DESC`) as unknown as {
      slug: string;
      updated_at: Date;
    }[];
  });
}

export async function getAcceptingJob(id: string): Promise<{ id: string; job_code: string; title: string } | null> {
  const sql = db();
  const [row] = await sql`SELECT j.id, j.job_code, j.title FROM jobs j WHERE j.id = ${id} AND ${accepting(sql)}`;
  return (row as { id: string; job_code: string; title: string }) ?? null;
}

/* --------------------------------------------------------------- admin */

export async function listJobs(
  _admin: Admin,
  filter: { status?: JobStatus | null; q?: string | null },
): Promise<AdminJobRow[]> {
  const sql = db();
  const q = filter.q?.trim() ? `%${filter.q.trim()}%` : null;
  return (await sql`
    SELECT j.id, j.job_code, j.slug, j.status, j.title, j.department, j.employment_type, j.internship_paid,
           j.posted_at, to_char(j.application_deadline, 'YYYY-MM-DD') AS application_deadline,
           ${accepting(sql)} AS accepting,
           (SELECT count(*)::int FROM applications a WHERE a.job_id = j.id) AS applications,
           (SELECT count(*)::int FROM applications a WHERE a.job_id = j.id AND a.status = 'new') AS new_applications
    FROM jobs j
    WHERE (${filter.status ?? null}::text IS NULL OR j.status = ${filter.status ?? null}::text)
      AND (${q}::text IS NULL OR j.title ILIKE ${q}::text OR j.job_code ILIKE ${q}::text)
    ORDER BY CASE j.status WHEN 'open' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, j.created_at DESC`) as unknown as AdminJobRow[];
}

export async function getJob(_admin: Admin, id: string): Promise<Job | null> {
  if (!isUuid(id)) return null;
  const sql = db();
  const [row] = await sql`SELECT ${cols(sql)} FROM jobs j WHERE j.id = ${id}`;
  return (row as unknown as Job) ?? null;
}

export async function jobStatusCounts(jobId: string): Promise<Record<ApplicationStatus | "all", number>> {
  const sql = db();
  const rows = await sql`SELECT status, count(*)::int AS n FROM applications WHERE job_id = ${jobId} GROUP BY status`;
  const out = { all: 0 } as Record<ApplicationStatus | "all", number>;
  for (const r of rows) {
    out[r.status as ApplicationStatus] = r.n;
    out.all += r.n;
  }
  return out;
}

export function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export type SaveResult =
  | { ok: true; id: string; slug: string; jobCode: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

function values(d: JobData) {
  return {
    title: d.title,
    department: d.department,
    employment_type: d.employment_type,
    work_mode: d.work_mode,
    internship_paid: d.internship_paid,
    duration_value: d.duration_value,
    duration_unit: d.duration_unit,
    experience_min_years: d.experience_min_years,
    experience_max_years: d.experience_max_years,
    comp_min: d.comp_min,
    comp_max: d.comp_max,
    comp_currency: d.comp_currency,
    comp_period: d.comp_period,
    comp_visible: d.comp_visible,
    comp_note: d.comp_note,
    openings: d.openings,
    summary: d.summary,
    description: d.description,
    education: d.education,
    education_level: d.education_level,
    work_schedule: d.work_schedule,
    application_deadline: d.application_deadline,
    start_date: d.start_date,
  };
}

async function nextJobCode(q: Q): Promise<string> {
  const tx = asSql(q);
  const year = Number(todayIst().slice(0, 4));
  const [row] = await tx`
    INSERT INTO job_counters (year, last_no) VALUES (${year}::int, 1)
    ON CONFLICT (year) DO UPDATE SET last_no = job_counters.last_no + 1
    RETURNING last_no`;
  return `BXC-${year}-${String(row.last_no).padStart(4, "0")}`;
}

function slugTaken(err: unknown) {
  return isUniqueViolation(err, "jobs_slug_key");
}

async function freeSlug(sql: Sql, slug: string, exceptId?: string): Promise<string> {
  for (let i = 2; i < 50; i++) {
    const candidate = `${slug.slice(0, 76)}-${i}`;
    const [row] = await sql`SELECT 1 FROM jobs WHERE slug = ${candidate} AND id <> ${exceptId ?? "00000000-0000-0000-0000-000000000000"}::uuid`;
    if (!row) return candidate;
  }
  return `${slug.slice(0, 70)}-${Date.now() % 100000}`;
}

/** Writes the array columns with explicit casts (postgres.js v4 lets the server type parameters). */
async function writeArrays(q: Q, id: string, d: JobData) {
  const tx = asSql(q);
  await tx`
    UPDATE jobs SET
      locations = ${JSON.stringify(d.locations)}::text::jsonb,
      remote_countries = ${d.remote_countries}::text[],
      responsibilities = ${d.responsibilities}::text[],
      requirements = ${d.requirements}::text[],
      nice_to_haves = ${d.nice_to_haves}::text[],
      skills = ${d.skills}::text[],
      benefits = ${d.benefits}::text[],
      interview_process = ${d.interview_process}::text[]
    WHERE id = ${id}`;
}

export async function createJob(admin: Admin, d: JobData, publish: boolean): Promise<SaveResult> {
  if (publish) {
    const problems = publishProblems(d, todayIst());
    if (Object.keys(problems).length) return { ok: false, message: "Fix these fields to publish.", fieldErrors: problems };
  }
  const sql = db();
  try {
    const res = await sql.begin(async (tx) => {
      const jobCode = await nextJobCode(tx);
      const v = values(d);
      const [row] = await tx`
        INSERT INTO jobs ${tx({ ...v, job_code: jobCode, slug: d.slug, status: "draft", created_by: admin.id, updated_by: admin.id } as never)}
        RETURNING id`;
      await writeArrays(tx, row.id, d);
      if (publish) await tx`UPDATE jobs SET status = 'open', posted_at = now() WHERE id = ${row.id}`;
      return { id: row.id as string, jobCode };
    });
    await audit(admin, { action: "job.create", entityType: "job", entityId: res.id, entityLabel: res.jobCode, detail: { published: publish } });
    if (publish) await audit(admin, { action: "job.publish", entityType: "job", entityId: res.id, entityLabel: res.jobCode });
    return { ok: true, id: res.id, slug: d.slug, jobCode: res.jobCode };
  } catch (err) {
    if (slugTaken(err)) {
      const suggestion = await freeSlug(sql, d.slug);
      return { ok: false, message: "That URL name is taken.", fieldErrors: { slug: `Already used. Try "${suggestion}".` } };
    }
    throw err;
  }
}

export async function updateJob(admin: Admin, id: string, d: JobData, publish: boolean): Promise<SaveResult> {
  const sql = db();
  const current = await getJob(admin, id);
  if (!current) return { ok: false, message: "This job no longer exists." };
  if (publish || current.status === "open") {
    const problems = publishProblems(d, todayIst());
    // A deadline that has passed is fine on a job that is already open; it simply stops accepting.
    if (!publish) delete problems.application_deadline;
    if (Object.keys(problems).length)
      return { ok: false, message: publish ? "Fix these fields to publish." : "An open job needs these fields.", fieldErrors: problems };
  }
  // The URL is locked once a job has been published.
  const slug = current.posted_at ? current.slug : d.slug;
  try {
    await sql.begin(async (tx) => {
      const v = values(d);
      await tx`UPDATE jobs SET ${tx({ ...v, slug, updated_by: admin.id } as never)} WHERE id = ${id}`;
      await writeArrays(tx, id, d);
      if (publish && current.status === "draft")
        await tx`UPDATE jobs SET status = 'open', posted_at = coalesce(posted_at, now()) WHERE id = ${id}`;
    });
  } catch (err) {
    if (slugTaken(err)) {
      const suggestion = await freeSlug(sql, d.slug, id);
      return { ok: false, message: "That URL name is taken.", fieldErrors: { slug: `Already used. Try "${suggestion}".` } };
    }
    throw err;
  }
  await audit(admin, { action: "job.update", entityType: "job", entityId: id, entityLabel: current.job_code });
  if (publish && current.status === "draft")
    await audit(admin, { action: "job.publish", entityType: "job", entityId: id, entityLabel: current.job_code });
  return { ok: true, id, slug, jobCode: current.job_code };
}

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

export async function setJobStatus(admin: Admin, id: string, to: "open" | "closed"): Promise<ActionResult & { slug?: string }> {
  const job = await getJob(admin, id);
  if (!job) return { ok: false, message: "This job no longer exists." };
  const sql = db();
  if (to === "open") {
    if (job.status === "draft") {
      const problems = publishProblems(job as unknown as JobData, todayIst());
      if (Object.keys(problems).length)
        return { ok: false, message: `Edit the job first: ${Object.values(problems)[0]}` };
    }
    if (job.application_deadline && job.application_deadline < todayIst())
      return { ok: false, message: "The application deadline has passed. Change it before reopening." };
    await sql`UPDATE jobs SET status = 'open', closed_at = NULL, posted_at = coalesce(posted_at, now()), updated_by = ${admin.id} WHERE id = ${id}`;
    await audit(admin, { action: job.status === "draft" ? "job.publish" : "job.reopen", entityType: "job", entityId: id, entityLabel: job.job_code });
  } else {
    if (job.status !== "open") return { ok: false, message: "Only an open job can be closed." };
    await sql`UPDATE jobs SET status = 'closed', closed_at = now(), updated_by = ${admin.id} WHERE id = ${id}`;
    await audit(admin, { action: "job.close", entityType: "job", entityId: id, entityLabel: job.job_code });
  }
  return { ok: true, slug: job.slug };
}

export async function duplicateJob(admin: Admin, id: string): Promise<SaveResult> {
  const job = await getJob(admin, id);
  if (!job) return { ok: false, message: "This job no longer exists." };
  const sql = db();
  const slug = await freeSlug(sql, job.slug.replace(/-\d+$/, ""));
  const res = await sql.begin(async (tx) => {
    const jobCode = await nextJobCode(tx);
    const [row] = await tx`
      INSERT INTO jobs (job_code, slug, status, title, department, employment_type, work_mode, locations, remote_countries,
        internship_paid, duration_value, duration_unit, experience_min_years, experience_max_years, comp_min, comp_max,
        comp_currency, comp_period, comp_visible, comp_note, openings, summary, description, responsibilities, requirements,
        nice_to_haves, skills, benefits, interview_process, education, education_level, work_schedule, start_date,
        created_by, updated_by)
      SELECT ${jobCode}, ${slug}, 'draft', title, department, employment_type, work_mode, locations, remote_countries,
        internship_paid, duration_value, duration_unit, experience_min_years, experience_max_years, comp_min, comp_max,
        comp_currency, comp_period, comp_visible, comp_note, openings, summary, description, responsibilities, requirements,
        nice_to_haves, skills, benefits, interview_process, education, education_level, work_schedule, start_date,
        ${admin.id}, ${admin.id}
      FROM jobs WHERE id = ${id}
      RETURNING id`;
    return { id: row.id as string, jobCode };
  });
  await audit(admin, { action: "job.duplicate", entityType: "job", entityId: res.id, entityLabel: res.jobCode, detail: { from: job.job_code } });
  return { ok: true, id: res.id, slug, jobCode: res.jobCode };
}

/** Deletes every resume file of the job from the bucket, then the job and its applications. */
export async function deleteJob(admin: Admin, id: string, typedCode: string): Promise<ActionResult & { slug?: string }> {
  const job = await getJob(admin, id);
  if (!job) return { ok: false, message: "This job no longer exists." };
  if (typedCode.trim().toUpperCase() !== job.job_code) return { ok: false, message: `Type ${job.job_code} to confirm.` };
  const sql = db();
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM applications WHERE job_id = ${id}`;
  if (n > 0 && admin.role !== "owner") return { ok: false, message: "Only the owner can delete a job that has applications." };
  try {
    const keys = (await sql`SELECT r.object_key FROM resumes r JOIN applications a ON a.id = r.application_id WHERE a.job_id = ${id}`).map(
      (r) => r.object_key as string,
    );
    await deleteObjects(keys);
    await deleteObjects(await listKeys(`resumes/${job.job_code}/`));
  } catch (err) {
    console.error("[jobs] storage delete failed", err instanceof Error ? err.message : err);
    return { ok: false, message: "Could not delete the resume files from storage. Nothing was deleted. Try again." };
  }
  await sql`DELETE FROM jobs WHERE id = ${id}`;
  await audit(admin, { action: "job.delete", entityType: "job", entityId: id, entityLabel: job.job_code, detail: { applications: n } });
  return { ok: true, slug: job.slug };
}
