import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { educationLevels } from "@/content/careers";
import { lightTextToReact } from "@/lib/careers/richtext";
import type { Job } from "@/lib/server/jobs";

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-border pt-8 first:border-t-0 first:pt-0">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function List({ items, ordered = false }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={`${ordered ? "list-decimal" : "list-disc"} space-y-2 pl-5 text-body text-foreground marker:text-muted-foreground`}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </Tag>
  );
}

/** The job advertisement. Every section renders only when it has content. */
export function JobBody({ job }: { job: Job }) {
  return (
    <div className="space-y-8">
      <Block id="about-role" title="About the role">
        <div className="space-y-4 text-body text-foreground">
          {lightTextToReact(job.description, { ul: "list-disc space-y-2 pl-5 marker:text-muted-foreground" })}
        </div>
      </Block>
      {job.responsibilities.length ? (
        <Block id="you-will" title="What you will do">
          <List items={job.responsibilities} />
        </Block>
      ) : null}
      {job.requirements.length ? (
        <Block id="looking-for" title="What we are looking for">
          <List items={job.requirements} />
        </Block>
      ) : null}
      {job.nice_to_haves.length ? (
        <Block id="nice-to-have" title="Nice to have">
          <List items={job.nice_to_haves} />
        </Block>
      ) : null}
      {job.skills.length ? (
        <Block id="skills" title="Skills">
          <ul className="flex flex-wrap gap-2">
            {job.skills.map((s) => (
              <li key={s}>
                <Badge tone="outline">{s}</Badge>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {job.education || job.education_level ? (
        <Block id="education" title="Education">
          <p className="text-body text-foreground">
            {[job.education_level ? educationLevels[job.education_level as keyof typeof educationLevels] : null, job.education]
              .filter(Boolean)
              .join(". ")}
          </p>
        </Block>
      ) : null}
      {job.benefits.length ? (
        <Block id="we-offer" title="What we offer">
          <List items={job.benefits} />
        </Block>
      ) : null}
      {job.interview_process.length ? (
        <Block id="hiring-process" title="Hiring process">
          <List items={job.interview_process} ordered />
        </Block>
      ) : null}
    </div>
  );
}
