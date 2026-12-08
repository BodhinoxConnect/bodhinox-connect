import { downloadZip } from "client-zip";
import { applicationStatuses, noticePeriods, type ApplicationStatus } from "@/content/careers";
import { fileSafeName } from "@/lib/careers/format";
import { resumesForJob } from "@/lib/server/applications";
import { audit } from "@/lib/server/audit";
import { getAdmin } from "@/lib/server/auth";
import { getJob } from "@/lib/server/jobs";
import { getObjectStream } from "@/lib/server/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Files per ZIP. Bigger jobs download in parts: ?part=2, ?part=3 … */
const ZIP_PART_SIZE = 100;

/** Spreadsheet apps run cells starting with = + - @ as formulas: prefix them with a quote. */
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * GET /bodhidesk/files/jobs/:jobId/resumes.zip[?status=…&part=N]
 * Streams resumes straight from the bucket into a ZIP, with candidates.csv and,
 * if any file could not be read, MISSING.txt.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return Response.redirect(new URL("/bodhidesk/login", request.url), 303);

  const { id } = await params;
  const job = await getJob(admin, id);
  if (!job) return new Response("Job not found.", { status: 404, headers: { "Cache-Control": "no-store" } });

  const sp = new URL(request.url).searchParams;
  const rawStatus = sp.get("status");
  const status = rawStatus && rawStatus in applicationStatuses ? (rawStatus as ApplicationStatus) : null;
  const part = Math.max(1, Number.parseInt(sp.get("part") ?? "1", 10) || 1);

  const all = await resumesForJob(job.id, status);
  const rows = all.slice((part - 1) * ZIP_PART_SIZE, part * ZIP_PART_SIZE);
  if (rows.length === 0) return new Response("No resumes to download.", { status: 404, headers: { "Cache-Control": "no-store" } });

  const parts = Math.ceil(all.length / ZIP_PART_SIZE);
  const base = `${job.job_code}${status ? `-${status}` : ""}${parts > 1 ? `-part-${part}-of-${parts}` : ""}`;

  const csv = [
    ["Reference", "Name", "Email", "Phone", "Status", "Experience (years)", "Can start", "Applied (UTC)", "File"].map(csvCell).join(","),
    ...rows.map((r) =>
      [
        r.ref_code,
        r.full_name,
        r.email,
        r.phone,
        applicationStatuses[r.status].label,
        r.experience_years,
        noticePeriods[r.notice_period],
        new Date(r.created_at).toISOString(),
        `${fileSafeName(r.full_name)}-${r.ref_code}.${r.file_type}`,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\r\n");

  const missing: string[] = [];
  async function* files() {
    yield { name: "candidates.csv", input: `﻿${csv}`, lastModified: new Date() };
    for (const r of rows) {
      const obj = await getObjectStream(r.object_key).catch(() => null);
      if (!obj) {
        missing.push(`${r.ref_code} ${r.full_name}`);
        continue;
      }
      yield {
        name: `${fileSafeName(r.full_name)}-${r.ref_code}.${r.file_type}`,
        input: obj.stream,
        lastModified: new Date(r.uploaded_at),
        size: obj.size,
      };
    }
    if (missing.length) {
      yield {
        name: "MISSING.txt",
        input: `These resumes could not be read from storage:\r\n${missing.join("\r\n")}\r\n`,
        lastModified: new Date(),
      };
    }
  }

  await audit(admin, {
    action: "resume.zip",
    entityType: "job",
    entityId: job.id,
    entityLabel: job.job_code,
    detail: { status, part, files: rows.length },
  });

  const zip = downloadZip(files());
  return new Response(zip.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${base}-resumes.zip"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
