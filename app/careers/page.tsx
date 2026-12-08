import { JobsExplorer } from "@/components/careers/JobsExplorer";
import { SectionHeading } from "@/components/home/SectionHeading";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Container } from "@/components/ui/Container";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { careersCopy } from "@/content/careers";
import { site } from "@/content/site";
import { pageMetadata } from "@/lib/seo";
import { getOpenJobs } from "@/lib/server/jobs";

// Rebuilt at most every 5 minutes, and at once when a job is published or closed.
export const revalidate = 300;

export const metadata = pageMetadata({
  title: "Careers: open roles and internships",
  description:
    "Open jobs and internships at Bodhinox Connect, the WhatsApp and Instagram CRM for Indian businesses. See each role's details and apply online with your resume.",
  path: "/careers",
});

export default async function Page() {
  const jobs = await getOpenJobs();

  return (
    <>
      <Container className="pt-10 pb-12 md:pt-14 md:pb-16">
        <Breadcrumbs items={[{ name: "Careers", path: "/careers" }]} />
        <div className="mt-10 max-w-3xl">
          <Eyebrow>Careers</Eyebrow>
          <h1 className="mt-3 text-hero">Build the CRM Indian businesses talk to customers with</h1>
          <p className="mt-6 text-lead text-muted-foreground">{careersCopy.intro}</p>
        </div>
      </Container>

      <Container className="pb-16 md:pb-24">
        <section aria-labelledby="open-roles">
          <h2 id="open-roles" className="sr-only">
            Open roles
          </h2>
          <JobsExplorer jobs={jobs} />
        </section>
      </Container>

      <section aria-labelledby="how-we-hire" className="border-t border-border bg-card py-16 md:py-24">
        <Container>
          <SectionHeading id="how-we-hire" eyebrow="How we hire" title="Simple and quick, from application to offer" />
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {careersCopy.howWeHire.map((step, i) => (
              <li key={step.title} className="rounded-card border border-border bg-background p-6">
                <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-small font-semibold text-primary-strong">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-body font-semibold text-foreground">{step.title}</h3>
                <p className="mt-2 text-small text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-10 text-body text-muted-foreground">
            Don&apos;t see your role? Write to{" "}
            <a href={site.mailto} className="text-primary underline underline-offset-4 hover:text-primary-hover">
              {site.email}
            </a>
            .
          </p>
        </Container>
      </section>
    </>
  );
}
