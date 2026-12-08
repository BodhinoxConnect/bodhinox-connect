import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { newApplicationCount } from "@/lib/server/applications";
import { requireAdmin } from "@/lib/server/auth";

/** Shell only. Every page and action below checks the session again itself. */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const newCount = await newApplicationCount();
  return (
    <AdminShell admin={admin} newCount={newCount}>
      {children}
    </AdminShell>
  );
}
