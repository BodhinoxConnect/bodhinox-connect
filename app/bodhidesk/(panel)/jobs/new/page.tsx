import { JobForm } from "@/components/admin/JobForm";
import { PageHeader } from "@/components/admin/ui";
import { emptyJob } from "@/lib/careers/job-form-values";
import { requireAdmin } from "@/lib/server/auth";

export const metadata = { title: "Post a job" };

export default async function Page() {
  await requireAdmin();
  return (
    <>
      <PageHeader
        title="Post a job"
        description="Save a draft any time. A job code is given when you first save; the job shows on the careers page once you publish."
        back={{ href: "/bodhidesk/jobs", label: "Jobs" }}
      />
      <JobForm id={null} initial={emptyJob} status="draft" slugLocked={false} />
    </>
  );
}
