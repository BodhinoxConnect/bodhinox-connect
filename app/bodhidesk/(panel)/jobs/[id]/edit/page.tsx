import { notFound } from "next/navigation";
import { JobForm } from "@/components/admin/JobForm";
import { PageHeader } from "@/components/admin/ui";
import { jobToValues } from "@/lib/careers/job-form-values";
import { requireAdmin } from "@/lib/server/auth";
import { getJob } from "@/lib/server/jobs";

export const metadata = { title: "Edit job" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const job = await getJob(admin, id);
  if (!job) notFound();
  return (
    <>
      <PageHeader title={`Edit ${job.title}`} description={job.job_code} back={{ href: `/bodhidesk/jobs/${job.id}`, label: "Back to the job" }} />
      <JobForm id={job.id} initial={jobToValues(job)} status={job.status} slugLocked={job.posted_at !== null} />
    </>
  );
}
