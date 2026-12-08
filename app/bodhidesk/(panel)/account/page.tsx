import { SessionTools } from "@/components/admin/AdminTools";
import { ChangePasswordForm } from "@/components/admin/AuthForms";
import { Card, PageHeader } from "@/components/admin/ui";
import { formatDateTime } from "@/lib/careers/format";
import { listSessions } from "@/lib/server/admins";
import { requireAdmin } from "@/lib/server/auth";

export const metadata = { title: "Your account" };

function device(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export default async function Page() {
  const admin = await requireAdmin();
  const sessions = await listSessions(admin.id);
  return (
    <>
      <PageHeader title="Your account" description={`${admin.name} · ${admin.email} · ${admin.role === "owner" ? "Owner" : "Admin"}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Change password">
          <ChangePasswordForm />
        </Card>
        <Card title="Signed in on" actions={sessions.length > 1 ? <SessionTools /> : null}>
          <ul className="-my-2 divide-y divide-border">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-small font-medium">{device(s.user_agent)}</p>
                  <p className="text-micro text-muted-foreground">
                    Signed in {formatDateTime(s.created_at)} · last active {formatDateTime(s.last_seen_at)}
                  </p>
                </div>
                <SessionTools id={s.id} current={s.id === admin.sessionId} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
