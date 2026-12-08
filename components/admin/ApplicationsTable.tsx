"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteApplications } from "@/lib/actions/applications";
import { ActionButton } from "@/components/admin/ActionButton";
import { StatusBadge, table } from "@/components/admin/ui";
import { cx } from "@/components/ui/cx";
import { noticePeriods, type ApplicationStatus, type NoticePeriod } from "@/content/careers";
import { formatDate } from "@/lib/careers/format";

export type TableRow = {
  id: string;
  ref_code: string;
  status: ApplicationStatus;
  full_name: string;
  email: string;
  experience_years: number;
  notice_period: NoticePeriod;
  created_at: Date | string;
  job_id: string;
  job_title: string;
  job_code: string;
  resume_id: string | null;
};

/** Applications list. Owners get checkboxes and a bulk delete. */
export function ApplicationsTable({ rows, canDelete, showJob = true }: { rows: TableRow[]; canDelete: boolean; showJob?: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const all = rows.length > 0 && picked.length === rows.length;

  return (
    <>
      {canDelete && picked.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-control border border-border bg-card px-4 py-2 text-small">
          <span>{picked.length} selected</span>
          <ActionButton
            variant="danger"
            run={async () => {
              const r = await deleteApplications(picked);
              if (r.ok) setPicked([]);
              return r;
            }}
            confirm={{
              title: `Delete ${picked.length} application${picked.length === 1 ? "" : "s"}?`,
              body: "Their details, notes, interviews and resume files are removed for good, including from cloud storage. This cannot be undone.",
              confirmLabel: "Delete for good",
              typeToConfirm: "DELETE",
            }}
          >
            Delete selected
          </ActionButton>
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      ) : null}
      <div className={table.wrap}>
        <table className={table.table}>
          <thead className={table.head}>
            <tr>
              {canDelete ? (
                <th className={cx(table.th, "w-10")}>
                  <input
                    type="checkbox"
                    aria-label="Select all on this page"
                    className="size-4 accent-[var(--color-primary)]"
                    checked={all}
                    onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])}
                  />
                </th>
              ) : null}
              <th className={table.th}>Candidate</th>
              {showJob ? <th className={table.th}>Job</th> : null}
              <th className={table.th}>Experience</th>
              <th className={table.th}>Can start</th>
              <th className={table.th}>Status</th>
              <th className={table.th}>Applied</th>
              <th className={table.th}>
                <span className="sr-only">Resume</span>
              </th>
            </tr>
          </thead>
          <tbody className={table.body}>
            {rows.map((r) => (
              <tr key={r.id} className={table.row}>
                {canDelete ? (
                  <td className={table.td}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.full_name}`}
                      className="size-4 accent-[var(--color-primary)]"
                      checked={picked.includes(r.id)}
                      onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))}
                    />
                  </td>
                ) : null}
                <td className={table.td}>
                  <Link href={`/bodhidesk/applications/${r.id}`} className="font-medium hover:text-primary">
                    {r.full_name}
                  </Link>
                  <p className="text-micro text-muted-foreground">
                    {r.ref_code} · {r.email}
                  </p>
                </td>
                {showJob ? (
                  <td className={table.td}>
                    <Link href={`/bodhidesk/jobs/${r.job_id}`} className="hover:text-primary">
                      {r.job_title}
                    </Link>
                    <p className="text-micro text-muted-foreground">{r.job_code}</p>
                  </td>
                ) : null}
                <td className={cx(table.td, "tabular-nums")}>{r.experience_years} yrs</td>
                <td className={table.td}>{noticePeriods[r.notice_period]}</td>
                <td className={table.td}>
                  <StatusBadge status={r.status} />
                </td>
                <td className={table.td}>{formatDate(r.created_at)}</td>
                <td className={cx(table.td, "text-right")}>
                  {r.resume_id ? (
                    <a href={`/bodhidesk/files/resumes/${r.id}`} className="text-primary hover:underline" aria-label={`Download resume of ${r.full_name}`}>
                      Resume
                    </a>
                  ) : (
                    <span className="text-micro text-muted-foreground">Deleted</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
