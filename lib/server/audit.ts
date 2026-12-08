import "server-only";
import { hashIp } from "./crypto";
import { asSql, db, type Q } from "./db";
import { clientInfo } from "./request";

export type AuditActor = { id: string; email: string } | null;

export type AuditEntry = {
  action: string;
  entityType?: "job" | "application" | "resume" | "admin" | "session" | null;
  entityId?: string | null;
  entityLabel?: string | null;
  /** Never put candidate names, emails or phone numbers here. */
  detail?: Record<string, unknown>;
};

/** Writes one audit row. Failures are logged, never thrown at the user. */
export async function audit(actor: AuditActor, entry: AuditEntry, tx?: Q): Promise<void> {
  try {
    const { ip } = await clientInfo().catch(() => ({ ip: null }));
    const sql = tx ? asSql(tx) : db();
    await sql`
      INSERT INTO admin_audit_log (admin_id, admin_email, action, entity_type, entity_id, entity_label, detail, ip_hash)
      VALUES (${actor?.id ?? null}, ${actor?.email ?? null}, ${entry.action}, ${entry.entityType ?? null},
              ${entry.entityId ?? null}, ${entry.entityLabel ?? null},
              ${JSON.stringify(entry.detail ?? {})}::text::jsonb, ${hashIp(ip)})`;
  } catch (err) {
    console.error("[audit] could not write", entry.action, err instanceof Error ? err.message : err);
  }
}

export type AuditRow = {
  id: string;
  admin_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  entity_label: string | null;
  detail: Record<string, unknown>;
  created_at: Date;
};

export const AUDIT_PAGE_SIZE = 50;

/** Newest first, optionally filtered by action prefix (e.g. "resume") or admin email. */
export async function listAudit(f: { action?: string | null; who?: string | null; page?: number }): Promise<{ rows: AuditRow[]; total: number }> {
  const sql = db();
  const action = f.action?.trim() ? `${f.action.trim()}%` : null;
  const who = f.who?.trim() ? `%${f.who.trim()}%` : null;
  const page = Math.max(1, f.page ?? 1);
  const where = sql`
    WHERE (${action}::text IS NULL OR action LIKE ${action}::text)
      AND (${who}::text IS NULL OR admin_email ILIKE ${who}::text)`;
  const rows = await sql`
    SELECT id::text AS id, admin_email, action, entity_type, entity_id, entity_label, detail, created_at
    FROM admin_audit_log ${where}
    ORDER BY created_at DESC LIMIT ${AUDIT_PAGE_SIZE}::int OFFSET ${(page - 1) * AUDIT_PAGE_SIZE}::int`;
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM admin_audit_log ${where}`;
  return { rows: rows as unknown as AuditRow[], total: n };
}
