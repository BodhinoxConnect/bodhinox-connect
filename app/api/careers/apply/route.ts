import { after } from "next/server";
import { applicationReceivedEmail, newApplicationAlertEmail, sendEmail } from "@/lib/server/email";
import { randomUUID } from "node:crypto";
import { RESUME_MAX_BYTES, RESUME_MIN_BYTES } from "@/content/careers";
import { PAGE_DATES } from "@/content/seo";
import { CONTENT_TYPES, detectResumeType, extensionOf, sanitizeFilename } from "@/lib/careers/filetype";
import { applicationSchema, fieldErrors } from "@/lib/careers/schemas";
import { alreadyApplied, insertApplication } from "@/lib/server/applications";
import { hashIp, sha256Hex } from "@/lib/server/crypto";
import { isUniqueViolation } from "@/lib/server/db";
import { isDbConfigured, isStorageConfigured } from "@/lib/server/env";
import { getAcceptingJob } from "@/lib/server/jobs";
import { isLimited, recordHit } from "@/lib/server/rate-limit";
import { clientInfoFrom, isSameOrigin } from "@/lib/server/request";
import { deleteObject, putResume } from "@/lib/server/storage";

export const maxDuration = 30;

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Looks like a real reference, so bots cannot tell they were caught. */
function fakeRef() {
  return `BXA-${new Date().getFullYear()}-${String(10000 + Math.floor(Math.random() * 89999)).slice(0, 5)}`;
}

export async function POST(request: Request) {
  if (!isDbConfigured() || !isStorageConfigured()) return json(503, { error: "unavailable" });
  if (!isSameOrigin(request)) return json(403, { error: "forbidden" });
  if (!(request.headers.get("content-type") || "").startsWith("multipart/form-data")) return json(415, { error: "unsupported" });

  const length = Number(request.headers.get("content-length") || "0");
  if (!length) return json(411, { error: "length_required" });
  if (length > RESUME_MAX_BYTES + 512 * 1024) return json(413, { error: "too_large" });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: "bad_request" });
  }

  // Spam trap and too-fast submissions: pretend it worked, store nothing.
  const elapsed = Number(form.get("elapsedMs") || "0");
  if (String(form.get("website") || "") !== "" || !(elapsed >= 3000)) return json(201, { ok: true, refCode: fakeRef() });

  const parsed = applicationSchema.safeParse({
    jobId: form.get("jobId"),
    full_name: form.get("full_name") ?? "",
    email: form.get("email") ?? "",
    phone: form.get("phone") ?? "",
    current_location: form.get("current_location") ?? "",
    current_title: form.get("current_title") ?? "",
    current_company: form.get("current_company") ?? "",
    experience_years: form.get("experience_years") ?? "",
    notice_period: form.get("notice_period") ?? "",
    expected_salary: form.get("expected_salary") ?? "",
    linkedin_url: form.get("linkedin_url") ?? "",
    portfolio_url: form.get("portfolio_url") ?? "",
    cover_note: form.get("cover_note") ?? "",
    consent: form.get("consent") === "true",
  });
  if (!parsed.success) return json(422, { error: "validation", fieldErrors: fieldErrors(parsed.error) });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- consent is checked by the schema, not stored as a field
  const { jobId, consent: _consent, ...data } = parsed.data;

  const { ip, userAgent } = clientInfoFrom(request);
  const ipHash = hashIp(ip);
  try {
    if ((await isLimited("apply_ip", ipHash)) || (await isLimited("apply_email", data.email))) return json(429, { error: "rate_limited" });

    const job = await getAcceptingJob(jobId);
    if (!job) return json(410, { error: "closed" });
    if (await alreadyApplied(job.id, data.email)) return json(409, { error: "duplicate" });

    const file = form.get("resume");
    if (!(file instanceof File)) return json(422, { error: "validation", fieldErrors: { resume: "Attach your resume." } });
    if (file.size < RESUME_MIN_BYTES || file.size > RESUME_MAX_BYTES)
      return json(file.size > RESUME_MAX_BYTES ? 413 : 422, {
        error: file.size > RESUME_MAX_BYTES ? "too_large" : "validation",
        fieldErrors: { resume: file.size > RESUME_MAX_BYTES ? "The resume is larger than 3 MB." : "This file looks empty." },
      });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectResumeType(bytes);
    const ext = extensionOf(file.name);
    if (!type || !["pdf", "doc", "docx"].includes(ext) || (ext === "pdf") !== (type === "pdf"))
      return json(422, { error: "validation", fieldErrors: { resume: "Upload a PDF, DOC or DOCX file." } });

    const id = randomUUID();
    const objectKey = `resumes/${job.job_code}/${id}.${type}`;
    await putResume(objectKey, bytes, CONTENT_TYPES[type]);

    try {
      const refCode = await insertApplication(
        {
          id,
          jobId: job.id,
          data,
          consentVersion: PAGE_DATES["/privacy"],
          ipHash,
          userAgent,
          resume: {
            objectKey,
            originalName: sanitizeFilename(file.name, type),
            fileType: type,
            contentType: CONTENT_TYPES[type],
            size: bytes.byteLength,
            sha256: sha256Hex(bytes),
          },
        },
        async (tx) => {
          await recordHit("apply_ip", ipHash, tx);
          await recordHit("apply_email", data.email, tx);
        },
      );
      // Emails go out after the response, so a slow or failed send never affects the applicant.
      after(async () => {
        await sendEmail(applicationReceivedEmail({ applicationId: id, name: data.full_name, email: data.email, refCode, jobTitle: job.title, jobCode: job.job_code }));
        await sendEmail(
          newApplicationAlertEmail({
            applicationId: id,
            refCode,
            jobTitle: job.title,
            jobCode: job.job_code,
            experienceYears: data.experience_years,
            location: data.current_location,
          }),
        );
      });
      return json(201, { ok: true, refCode });
    } catch (err) {
      await deleteObject(objectKey).catch(() => {});
      if (isUniqueViolation(err, "applications_one_per_job")) return json(409, { error: "duplicate" });
      throw err;
    }
  } catch (err) {
    console.error("[apply] failed", err instanceof Error ? err.message : err);
    return json(500, { error: "server" });
  }
}
