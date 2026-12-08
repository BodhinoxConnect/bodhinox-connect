import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplyForm } from "@/components/careers/ApplyForm";
import { JobBody } from "@/components/careers/JobBody";
import { JobFacts } from "@/components/careers/JobFacts";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { countries, workModes } from "@/content/careers";
import { site } from "@/content/site";
import { employmentLabel, formatDate } from "@/lib/careers/format";
import { lightTextToHtml, listToHtml, escapeHtml } from "@/lib/careers/richtext";
import { JsonLd, jobPostingJsonLd, ogImageUrl, pageMetadata } from "@/lib/seo";
import { getPublicJobBySlug, type Job } from "@/lib/server/jobs";

export const revalidate = 300;

// Job pages are built on first visit, then cached and refreshed on change.
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  const slice = s.slice(0, max - 1);
  return `${slice.slice(0, slice.lastIndexOf(" ") > 40 ? slice.lastIndexOf(" ") : slice.length)}…`;
}

function where(job: Job): string {
  return job.work_mode === "remote" ? "Remote" : job.locations[0]?.city ?? workModes[job.work_mode];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const job = await getPublicJobBySlug(slug);
  if (!job) return { title: "Role not found", robots: { index: false, follow: false } };
  const suffix = ` | ${site.name}`;
  const title = cut(`${job.title} (${where(job)})`, 60 - suffix.length);
  const meta = pageMetadata({ title, description: cut(job.summary, 160), path: `/careers/${job.slug}`, noIndex: !job.accepting });
  const image = { url: ogImageUrl("/careers"), width: 1200, height: 630, alt: "Careers at Bodhinox Connect" };
  return { ...meta, openGraph: { ...meta.openGraph, images: [image] }, twitter: { ...meta.twitter, images: [image.url] } };
}

function descriptionHtml(job: Job): string {
  return [
    `<p>${escapeHtml(job.summary)}</p>`,
    lightTextToHtml(job.description),
    listToHtml("Responsibilities", job.responsibilities),
    listToHtml("Requirements", job.requirements),
    listToHtml("Nice to have", job.nice_to_haves),
    listToHtml("Skills", job.skills),
    listToHtml("Benefits", job.benefits),
  ].join("");
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const job = await getPublicJobBySlug(slug);
  if (!job) notFound();
  const internship = job.employment_type === "internship";

  return (
    <Container className="pt-10 pb-28 md:pt-14 lg:pb-24">
      <Breadcrumbs
        items={[
          { name: "Careers", path: "/careers" },
          { name: job.title, path: `/careers/${job.slug}` },
        ]}
      />
      {job.accepting && job.posted_at ? (
        <JsonLd
          data={jobPostingJsonLd({
            ...job,
            posted_at: job.posted_at,
            descriptionHtml: descriptionHtml(job),
            remoteCountryNames: job.remote_countries.map((c) => countries[c as keyof typeof countries] ?? c),
          })}
        />
      ) : null}

      <header className="mt-10 max-w-3xl">
        <p className="text-small text-muted-foreground">{job.department}</p>
        <h1 className="mt-2 text-h1">{job.title}</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="primary">{employmentLabel(job)}</Badge>
          <Badge tone="neutral">{workModes[job.work_mode]}</Badge>
          {!job.accepting ? <Badge tone="outline">Closed</Badge> : null}
        </div>
        <p className="mt-4 text-small text-muted-foreground">
          {job.job_code}
          {job.posted_at ? ` · Posted ${formatDate(job.posted_at)}` : ""}
        </p>
        <p className="mt-6 text-lead text-muted-foreground">{job.summary}</p>
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14">
        <div className="min-w-0">
          <div className="mb-10 rounded-card border border-border bg-card p-5 lg:hidden">
            <JobFacts job={job} />
          </div>

          <JobBody job={job} />

          <section id="apply" aria-labelledby="apply-title" className="mt-12 scroll-mt-24 rounded-card border border-border bg-card p-5 sm:p-8">
            {job.accepting ? (
              <>
                <h2 id="apply-title" className="text-h3">
                  Apply for this role
                </h2>
                <p className="mt-2 text-body text-muted-foreground">It takes about five minutes. We read every application.</p>
                <div className="mt-6">
                  <ApplyForm jobId={job.id} jobTitle={job.title} internship={internship} email={site.email} />
                </div>
              </>
            ) : (
              <>
                <h2 id="apply-title" className="text-h3">
                  This role is no longer accepting applications
                </h2>
                <p className="mt-2 text-body text-muted-foreground">Have a look at the roles that are open now.</p>
                <Link href="/careers" className={`${buttonClasses({ variant: "secondary", size: "md" })} mt-6`}>
                  See open roles
                </Link>
              </>
            )}
          </section>
        </div>

        <aside className="hidden lg:block" aria-label="Role summary">
          <div className="sticky top-24 rounded-card border border-border bg-card p-6">
            <JobFacts job={job} />
            {job.accepting ? (
              <a href="#apply" className={`${buttonClasses({ variant: "primary", size: "md" })} mt-6 w-full`}>
                Apply now
              </a>
            ) : (
              <p className="mt-6 text-small text-muted-foreground">This role is closed.</p>
            )}
          </div>
        </aside>
      </div>

      {job.accepting ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-glass p-3 backdrop-blur-xl lg:hidden">
          <a href="#apply" className={`${buttonClasses({ variant: "primary", size: "md" })} w-full`}>
            Apply now
          </a>
        </div>
      ) : null}
    </Container>
  );
}
