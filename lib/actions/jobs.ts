"use server";

import { revalidatePath } from "next/cache";
import { fieldErrors, jobSchema, type JobInput } from "@/lib/careers/schemas";
import { requireAdmin } from "@/lib/server/auth";
import {
  createJob,
  deleteJob as deleteJobRow,
  duplicateJob as duplicateJobRow,
  setJobStatus,
  updateJob,
  type SaveResult,
} from "@/lib/server/jobs";

/** Public pages that show jobs: refresh them after any visible change. */
function refreshPublic(slug?: string) {
  revalidatePath("/careers");
  revalidatePath("/careers/[slug]", "page");
  if (slug) revalidatePath(`/careers/${slug}`);
  revalidatePath("/sitemap.xml");
}

export async function saveJob(id: string | null, input: JobInput, publish: boolean): Promise<SaveResult> {
  const admin = await requireAdmin();
  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Some fields need attention.", fieldErrors: fieldErrors(parsed.error) };
  const res = id ? await updateJob(admin, id, parsed.data, publish) : await createJob(admin, parsed.data, publish);
  if (res.ok) {
    refreshPublic(res.slug);
    revalidatePath("/bodhidesk/jobs");
  }
  return res;
}

export async function changeJobStatus(id: string, to: "open" | "closed") {
  const admin = await requireAdmin();
  const res = await setJobStatus(admin, id, to);
  if (res.ok) {
    refreshPublic(res.slug);
    revalidatePath(`/bodhidesk/jobs/${id}`);
    revalidatePath("/bodhidesk/jobs");
  }
  return res;
}

export async function duplicateJob(id: string) {
  const admin = await requireAdmin();
  const res = await duplicateJobRow(admin, id);
  if (res.ok) revalidatePath("/bodhidesk/jobs");
  return res;
}

export async function deleteJob(id: string, typedCode: string) {
  const admin = await requireAdmin();
  const res = await deleteJobRow(admin, id, typedCode);
  if (res.ok) {
    refreshPublic(res.slug);
    revalidatePath("/bodhidesk/jobs");
  }
  return res;
}
