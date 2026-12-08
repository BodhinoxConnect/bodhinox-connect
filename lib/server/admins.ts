import "server-only";
import type { Admin, Role } from "./auth";
import { destroyAllSessions } from "./auth";
import { audit } from "./audit";
import { randomToken, sha256 } from "./crypto";
import { db, isUniqueViolation } from "./db";
import { isUuid } from "./jobs";
import { adminLinkEmail, sendEmail } from "./email";
import { hashPassword } from "./password.mjs";

export type AdminRow = {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_active: boolean;
  has_password: boolean;
  last_login_at: Date | null;
  created_at: Date;
};

export type ActionResult = { ok: true; message?: string; link?: string } | { ok: false; message: string; fieldErrors?: Record<string, string> };

const TOKEN_HOURS = 48;

export async function listAdmins(): Promise<AdminRow[]> {
  return (await db()`
    SELECT id, email::text AS email, name, role, is_active, password_hash IS NOT NULL AS has_password, last_login_at, created_at
    FROM admins ORDER BY role, created_at`) as unknown as AdminRow[];
}

async function issueToken(adminId: string, purpose: "invite" | "reset", by: string): Promise<string> {
  const raw = randomToken();
  const sql = db();
  await sql`UPDATE admin_tokens SET used_at = now() WHERE admin_id = ${adminId} AND used_at IS NULL`;
  await sql`
    INSERT INTO admin_tokens (admin_id, purpose, token_hash, expires_at, created_by)
    VALUES (${adminId}, ${purpose}, ${sha256(raw)}::bytea, now() + make_interval(hours => ${TOKEN_HOURS}::int), ${by})`;
  return raw;
}

export async function createAdmin(owner: Admin, input: { name: string; email: string; role: Role }, origin: string): Promise<ActionResult> {
  const sql = db();
  let id: string;
  try {
    const [row] = await sql`
      INSERT INTO admins (email, name, role, created_by) VALUES (${input.email}, ${input.name}, ${input.role}, ${owner.id}) RETURNING id`;
    id = row.id;
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, message: "That email already has an account.", fieldErrors: { email: "Already added." } };
    throw err;
  }
  const raw = await issueToken(id, "invite", owner.id);
  await audit(owner, { action: "admin.create", entityType: "admin", entityId: id, detail: { role: input.role } });
  const link = `${origin}/bodhidesk/set-password?token=${raw}`;
  const sent = await sendEmail(adminLinkEmail({ name: input.name, email: input.email, link, purpose: "invite", byName: owner.name }));
  return { ok: true, link, message: sent ? `Invite emailed to ${input.email}.` : undefined };
}

async function guardTarget(owner: Admin, id: string) {
  if (!isUuid(id)) return { error: "Admin not found." } as const;
  const [target] = await db()`SELECT id, role, is_active FROM admins WHERE id = ${id}`;
  if (!target) return { error: "Admin not found." } as const;
  return { target: target as { id: string; role: Role; is_active: boolean } } as const;
}

async function activeOwners(): Promise<number> {
  const [r] = await db()`SELECT count(*)::int AS n FROM admins WHERE role = 'owner' AND is_active`;
  return r.n;
}

export async function createResetLink(owner: Admin, id: string, origin: string): Promise<ActionResult> {
  const g = await guardTarget(owner, id);
  if ("error" in g) return { ok: false, message: g.error as string };
  const raw = await issueToken(id, "reset", owner.id);
  await audit(owner, { action: "admin.reset_link", entityType: "admin", entityId: id });
  const link = `${origin}/bodhidesk/set-password?token=${raw}`;
  const [t] = await db()`SELECT name, email::text AS email FROM admins WHERE id = ${id}`;
  const sent = t ? await sendEmail(adminLinkEmail({ name: t.name, email: t.email, link, purpose: "reset", byName: owner.name })) : false;
  return { ok: true, link, message: sent ? `Reset link emailed to ${t.email}.` : undefined };
}

export async function setAdminActive(owner: Admin, id: string, active: boolean): Promise<ActionResult> {
  const g = await guardTarget(owner, id);
  if ("error" in g) return { ok: false, message: g.error as string };
  if (id === owner.id) return { ok: false, message: "You cannot deactivate yourself." };
  if (!active && g.target.role === "owner" && (await activeOwners()) <= 1) return { ok: false, message: "The last owner cannot be deactivated." };
  await db()`UPDATE admins SET is_active = ${active} WHERE id = ${id}`;
  if (!active) await destroyAllSessions(id);
  await audit(owner, { action: active ? "admin.activate" : "admin.deactivate", entityType: "admin", entityId: id });
  return { ok: true };
}

export async function setAdminRole(owner: Admin, id: string, role: Role): Promise<ActionResult> {
  const g = await guardTarget(owner, id);
  if ("error" in g) return { ok: false, message: g.error as string };
  if (id === owner.id) return { ok: false, message: "You cannot change your own role." };
  if (g.target.role === "owner" && role !== "owner" && (await activeOwners()) <= 1) return { ok: false, message: "The last owner cannot be demoted." };
  await db()`UPDATE admins SET role = ${role} WHERE id = ${id}`;
  await audit(owner, { action: "admin.role", entityType: "admin", entityId: id, detail: { role } });
  return { ok: true };
}

export async function deleteAdmin(owner: Admin, id: string): Promise<ActionResult> {
  const g = await guardTarget(owner, id);
  if ("error" in g) return { ok: false, message: g.error as string };
  if (id === owner.id) return { ok: false, message: "You cannot delete yourself." };
  if (g.target.role === "owner" && (await activeOwners()) <= 1) return { ok: false, message: "The last owner cannot be deleted." };
  await db()`DELETE FROM admins WHERE id = ${id}`;
  await audit(owner, { action: "admin.delete", entityType: "admin", entityId: id });
  return { ok: true };
}

/** Looks up a valid, unused one-time link. */
export async function findToken(raw: string) {
  if (!raw || raw.length > 100) return null;
  const [t] = await db()`
    SELECT t.id, t.admin_id, t.purpose, a.email::text AS email, a.name
    FROM admin_tokens t JOIN admins a ON a.id = t.admin_id
    WHERE t.token_hash = ${sha256(raw)}::bytea AND t.used_at IS NULL AND t.expires_at > now() AND a.is_active`;
  return (t as { id: string; admin_id: string; purpose: "invite" | "reset"; email: string; name: string }) ?? null;
}

export async function setPasswordWithToken(raw: string, password: string): Promise<{ ok: boolean; email?: string }> {
  const t = await findToken(raw);
  if (!t) return { ok: false };
  const hash = await hashPassword(password);
  const sql = db();
  const done = await sql.begin(async (tx) => {
    const used = await tx`UPDATE admin_tokens SET used_at = now() WHERE id = ${t.id} AND used_at IS NULL RETURNING id`;
    if (used.length === 0) return false;
    await tx`UPDATE admins SET password_hash = ${hash}, password_changed_at = now() WHERE id = ${t.admin_id}`;
    await tx`DELETE FROM sessions WHERE admin_id = ${t.admin_id}`;
    return true;
  });
  if (!done) return { ok: false };
  await audit({ id: t.admin_id, email: t.email }, { action: "password.set_with_token", entityType: "admin", entityId: t.admin_id, detail: { purpose: t.purpose } });
  return { ok: true, email: t.email };
}

export async function listSessions(adminId: string) {
  return (await db()`
    SELECT id, created_at, last_seen_at, user_agent FROM sessions
    WHERE admin_id = ${adminId} AND expires_at > now() AND last_seen_at > now() - interval '8 hours'
    ORDER BY last_seen_at DESC`) as unknown as { id: string; created_at: Date; last_seen_at: Date; user_agent: string | null }[];
}
