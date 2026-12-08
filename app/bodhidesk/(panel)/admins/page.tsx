import { AdminRowTools, InviteAdminForm } from "@/components/admin/AdminTools";
import { Card, PageHeader, table } from "@/components/admin/ui";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/careers/format";
import { listAdmins } from "@/lib/server/admins";
import { requireOwner } from "@/lib/server/auth";

export const metadata = { title: "Admins" };

export default async function Page() {
  const owner = await requireOwner();
  const admins = await listAdmins();

  return (
    <>
      <PageHeader
        title="Admins"
        description="Owners can do everything. Admins can post jobs and manage candidates, but cannot delete applications or resumes, or manage admins."
      />
      <Card title="Add an admin" className="mb-6">
        <InviteAdminForm />
      </Card>
      <div className={table.wrap}>
        <table className={table.table}>
          <thead className={table.head}>
            <tr>
              <th className={table.th}>Person</th>
              <th className={table.th}>Role</th>
              <th className={table.th}>Status</th>
              <th className={table.th}>Last sign in</th>
              <th className={table.th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className={table.body}>
            {admins.map((a) => (
              <tr key={a.id} className={table.row}>
                <td className={table.td}>
                  <p className="font-medium">
                    {a.name} {a.id === owner.id ? <span className="text-micro text-muted-foreground">(you)</span> : null}
                  </p>
                  <p className="text-micro text-muted-foreground">{a.email}</p>
                </td>
                <td className={table.td}>{a.role === "owner" ? "Owner" : "Admin"}</td>
                <td className={table.td}>
                  {!a.is_active ? (
                    <Badge tone="outline">Deactivated</Badge>
                  ) : !a.has_password ? (
                    <Badge tone="warning">Invite pending</Badge>
                  ) : (
                    <Badge tone="success">Active</Badge>
                  )}
                </td>
                <td className={table.td}>{a.last_login_at ? formatDateTime(a.last_login_at) : "Never"}</td>
                <td className={table.td}>{a.id === owner.id ? null : <AdminRowTools id={a.id} name={a.name} active={a.is_active} role={a.role} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
