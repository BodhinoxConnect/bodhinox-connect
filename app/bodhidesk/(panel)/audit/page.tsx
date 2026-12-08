import { EmptyState, PageHeader, Pagination, table } from "@/components/admin/ui";
import { formatDateTime } from "@/lib/careers/format";
import { AUDIT_PAGE_SIZE, listAudit } from "@/lib/server/audit";
import { requireOwner } from "@/lib/server/auth";

export const metadata = { title: "Audit log" };

const groups = [
  ["", "Everything"],
  ["login", "Sign ins"],
  ["job", "Jobs"],
  ["application", "Applications"],
  ["resume", "Resumes"],
  ["admin", "Admins"],
  ["password", "Passwords"],
] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ action?: string; who?: string; page?: string }> }) {
  await requireOwner();
  const sp = await searchParams;
  const action = groups.some(([k]) => k === sp.action) ? sp.action : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const { rows, total } = await listAudit({ action, who: sp.who ?? null, page });
  const ctl = "h-10 rounded-control border border-input bg-card px-3 text-small focus:border-primary";

  const hrefFor = (p: number) => {
    const u = new URLSearchParams();
    if (action) u.set("action", action);
    if (sp.who) u.set("who", sp.who);
    if (p > 1) u.set("page", String(p));
    const s = u.toString();
    return `/bodhidesk/audit${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader title="Audit log" description="Who did what in the hiring panel. Kept for the life of the panel and never shown to admins." />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-micro text-muted-foreground">
          What
          <select name="action" defaultValue={action} className={ctl}>
            {groups.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-micro text-muted-foreground">
          Who
          <input name="who" defaultValue={sp.who ?? ""} placeholder="Admin email" className={ctl} />
        </label>
        <button type="submit" className="h-10 rounded-full border border-border bg-card px-4 text-small hover:bg-accent">
          Show
        </button>
      </form>
      {rows.length ? (
        <>
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.head}>
                <tr>
                  <th className={table.th}>When (IST)</th>
                  <th className={table.th}>Who</th>
                  <th className={table.th}>Action</th>
                  <th className={table.th}>On</th>
                  <th className={table.th}>Detail</th>
                </tr>
              </thead>
              <tbody className={table.body}>
                {rows.map((r) => (
                  <tr key={r.id} className={table.row}>
                    <td className={`${table.td} whitespace-nowrap`}>{formatDateTime(r.created_at)}</td>
                    <td className={table.td}>{r.admin_email ?? "—"}</td>
                    <td className={`${table.td} font-mono text-micro`}>{r.action}</td>
                    <td className={table.td}>{r.entity_label ?? (r.entity_type ? r.entity_type : "—")}</td>
                    <td className={`${table.td} max-w-72 truncate font-mono text-micro text-muted-foreground`} title={JSON.stringify(r.detail)}>
                      {Object.keys(r.detail ?? {}).length ? JSON.stringify(r.detail) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} total={total} pageSize={AUDIT_PAGE_SIZE} hrefFor={hrefFor} />
        </>
      ) : (
        <div className="rounded-card border border-border bg-card">
          <EmptyState title="Nothing logged yet" />
        </div>
      )}
    </>
  );
}
