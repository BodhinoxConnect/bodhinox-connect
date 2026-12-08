import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { hashIp, randomToken, sha256 } from "./crypto";
import { db } from "./db";
import { isDbConfigured, isProduction } from "./env";
import { clientInfo } from "./request";

export type Role = "owner" | "hr";
export type Admin = { id: string; email: string; name: string; role: Role; sessionId: string };

export const SESSION_COOKIE = isProduction ? "__Host-bxd" : "bxd";
const ABSOLUTE_DAYS = 7;
const IDLE_HOURS = 8;

/** The signed-in admin for this request, or null. Cached per request. */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  if (!isDbConfigured()) return null;
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw || raw.length > 100) return null;
  const sql = db();
  const [row] = await sql`
    SELECT s.id AS session_id, s.last_seen_at, a.id, a.email::text AS email, a.name, a.role
    FROM sessions s JOIN admins a ON a.id = s.admin_id
    WHERE s.token_hash = ${sha256(raw)}::bytea
      AND s.expires_at > now()
      AND s.last_seen_at > now() - make_interval(hours => ${IDLE_HOURS}::int)
      AND a.is_active AND a.password_hash IS NOT NULL`;
  if (!row) return null;
  // Slide the idle window at most every 5 minutes.
  if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60 * 1000) {
    await sql`UPDATE sessions SET last_seen_at = now() WHERE id = ${row.session_id}`.catch(() => {});
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role, sessionId: row.session_id };
});

/** Pages and Server Functions: the admin, or a redirect to the login page. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/bodhidesk/login");
  return admin;
}

/** Owner-only pages and actions. Others get a 404 so the page is not revealed. */
export async function requireOwner(): Promise<Admin> {
  const admin = await requireAdmin();
  if (admin.role !== "owner") notFound();
  return admin;
}

/** Route Handlers: the admin, or a Response to return. */
export async function adminOrResponse(): Promise<Admin | Response> {
  const admin = await getAdmin();
  if (!admin) return new Response("Not signed in", { status: 401, headers: { "Cache-Control": "no-store" } });
  return admin;
}

export async function createSession(adminId: string): Promise<void> {
  const raw = randomToken();
  const { ip, userAgent } = await clientInfo();
  const sql = db();
  await sql`DELETE FROM sessions WHERE admin_id = ${adminId} AND (expires_at < now() OR last_seen_at < now() - interval '8 hours')`;
  await sql`
    INSERT INTO sessions (admin_id, token_hash, expires_at, ip_hash, user_agent)
    VALUES (${adminId}, ${sha256(raw)}::bytea, now() + make_interval(days => ${ABSOLUTE_DAYS}::int), ${hashIp(ip)}, ${userAgent})`;
  (await cookies()).set(SESSION_COOKIE, raw, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: ABSOLUTE_DAYS * 24 * 60 * 60,
  });
}

export async function destroyCurrentSession(): Promise<void> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (raw && isDbConfigured()) await db()`DELETE FROM sessions WHERE token_hash = ${sha256(raw)}::bytea`;
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(adminId: string, exceptSessionId?: string): Promise<void> {
  const sql = db();
  if (exceptSessionId) await sql`DELETE FROM sessions WHERE admin_id = ${adminId} AND id <> ${exceptSessionId}`;
  else await sql`DELETE FROM sessions WHERE admin_id = ${adminId}`;
}
