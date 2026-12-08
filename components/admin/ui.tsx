import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { cx } from "@/components/ui/cx";
import { applicationStatuses, jobStatuses, type ApplicationStatus, type JobStatus } from "@/content/careers";
import { CalendarClock, Check } from "lucide-react";

/** Small building blocks for the hiring panel. Server-safe (no hooks). */

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="text-small text-muted-foreground hover:text-foreground">
            ← {back.label}
          </Link>
        ) : null}
        <h1 className={cx("text-h3 font-semibold", back && "mt-1")}>{title}</h1>
        {description ? <div className="mt-1 text-small text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("rounded-card border border-border bg-card", className)}>
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-body font-semibold">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, href }: { label: string; value: number | string; href?: string }) {
  const inner = (
    <>
      <p className="text-small text-muted-foreground">{label}</p>
      <p className="mt-1 text-h2 font-semibold tabular-nums">{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-card border border-border bg-card p-5 transition-colors hover:border-primary">
      {inner}
    </Link>
  ) : (
    <div className="rounded-card border border-border bg-card p-5">{inner}</div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-2 text-small text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const s = applicationStatuses[status];
  return (
    <Badge tone={s.tone}>
      {status === "interview_scheduled" ? <CalendarClock className="size-3.5" aria-hidden /> : null}
      {status === "hired" ? <Check className="size-3.5" aria-hidden /> : null}
      {s.label}
    </Badge>
  );
}

export function JobStatusBadge({ status, accepting }: { status: JobStatus; accepting?: boolean }) {
  if (status === "open" && accepting === false) return <Badge tone="warning">Deadline passed</Badge>;
  const s = jobStatuses[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const table = {
  wrap: "overflow-x-auto rounded-card border border-border bg-card",
  table: "w-full min-w-[720px] text-left text-small",
  head: "border-b border-border text-micro font-semibold tracking-[0.04em] text-muted-foreground uppercase",
  th: "px-4 py-3 font-semibold",
  body: "divide-y divide-border",
  row: "transition-colors hover:bg-accent",
  td: "px-4 py-3 align-top",
};

export function Pagination({ page, total, pageSize, hrefFor }: { page: number; total: number; pageSize: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const link = "inline-flex h-9 items-center rounded-full border border-border bg-card px-3 text-small hover:bg-accent";
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-small text-muted-foreground">
      <span>
        Page {page} of {pages} · {total} total
      </span>
      <span className="flex gap-2">
        {page > 1 ? (
          <Link className={link} href={hrefFor(page - 1)}>
            Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link className={link} href={hrefFor(page + 1)}>
            Next
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

/** A link from user input, shown as a link only for http(s). */
export function SafeLink({ href, children }: { href: string | null; children?: ReactNode }) {
  if (!href) return <span className="text-muted-foreground">—</span>;
  let ok = false;
  try {
    const u = new URL(href);
    ok = u.protocol === "https:" || u.protocol === "http:";
  } catch {}
  if (!ok) return <span>{href}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary underline underline-offset-4">
      {children ?? href}
    </a>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warning" | "success" | "destructive"; children: ReactNode }) {
  const tones = {
    neutral: "border-border bg-muted text-foreground",
    warning: "border-transparent bg-warning-soft text-foreground",
    success: "border-transparent bg-success-soft text-foreground",
    destructive: "border-destructive bg-destructive-soft text-foreground",
  };
  return <div className={cx("rounded-control border px-4 py-3 text-small", tones[tone])}>{children}</div>;
}
