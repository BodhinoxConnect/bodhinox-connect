"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { setPasswordWithToken } from "@/lib/server/admins";
import { audit } from "@/lib/server/audit";
import { createSession, destroyAllSessions, destroyCurrentSession, getAdmin, requireAdmin } from "@/lib/server/auth";
import { hashIp } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { isDbConfigured } from "@/lib/server/env";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/server/password.mjs";
import { isLimited, recordHit } from "@/lib/server/rate-limit";
import { clientInfo } from "@/lib/server/request";

export type FormState = { ok: boolean; message?: string; fieldErrors?: Record<string, string> } | null;

const LIMITED = "Too many attempts. Try again in 15 minutes.";

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  if (!isDbConfigured()) return { ok: false, message: "The hiring panel is not configured." };
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().min(3).max(254), password: z.string().min(1).max(200) })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, message: "Enter your email and password." };
  const { email, password } = parsed.data;

  const { ip } = await clientInfo();
  const ipKey = hashIp(ip);
  if ((await isLimited("login_fail_email", email)) || (await isLimited("login_fail_ip", ipKey))) return { ok: false, message: LIMITED };

  const [admin] = await db()`SELECT id, email::text AS email, password_hash, is_active FROM admins WHERE email = ${email}`;
  const check = await verifyPassword(password, admin?.password_hash ?? null);
  if (!admin || !check.ok || !admin.is_active) {
    await recordHit("login_fail_email", email);
    await recordHit("login_fail_ip", ipKey);
    await audit(null, { action: "login.fail", detail: { email } });
    return { ok: false, message: "Email or password is incorrect." };
  }
  if (check.needsRehash) await db()`UPDATE admins SET password_hash = ${await hashPassword(password)} WHERE id = ${admin.id}`;
  await createSession(admin.id);
  await db()`UPDATE admins SET last_login_at = now() WHERE id = ${admin.id}`;
  await audit({ id: admin.id, email: admin.email }, { action: "login", entityType: "admin", entityId: admin.id });
  redirect("/bodhidesk");
}

export async function logout(): Promise<void> {
  const admin = await getAdmin();
  await destroyCurrentSession();
  if (admin) await audit(admin, { action: "logout", entityType: "admin", entityId: admin.id });
  redirect("/bodhidesk/login");
}

export async function setPassword(_prev: FormState, form: FormData): Promise<FormState> {
  if (!isDbConfigured()) return { ok: false, message: "The hiring panel is not configured." };
  const { ip } = await clientInfo();
  const ipKey = hashIp(ip);
  if (await isLimited("setpw_ip", ipKey)) return { ok: false, message: "Too many attempts. Try again in an hour." };
  await recordHit("setpw_ip", ipKey);

  const token = String(form.get("token") || "");
  const password = String(form.get("password") || "");
  const confirm = String(form.get("confirm") || "");
  const email = String(form.get("email") || "");
  const problem = passwordProblem(password, { email });
  if (problem) return { ok: false, fieldErrors: { password: problem } };
  if (password !== confirm) return { ok: false, fieldErrors: { confirm: "The two passwords do not match." } };
  const res = await setPasswordWithToken(token, password);
  if (!res.ok) return { ok: false, message: "This link is not valid any more. Ask the owner for a new one." };
  redirect("/bodhidesk/login?set=1");
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const current = String(form.get("current") || "");
  const password = String(form.get("password") || "");
  const confirm = String(form.get("confirm") || "");
  const [row] = await db()`SELECT password_hash, name FROM admins WHERE id = ${admin.id}`;
  if (!(await verifyPassword(current, row?.password_hash)).ok) return { ok: false, fieldErrors: { current: "Your current password is not right." } };
  const problem = passwordProblem(password, { email: admin.email, name: row.name });
  if (problem) return { ok: false, fieldErrors: { password: problem } };
  if (password !== confirm) return { ok: false, fieldErrors: { confirm: "The two passwords do not match." } };
  if (password === current) return { ok: false, fieldErrors: { password: "Choose a password you have not used here." } };
  await db()`UPDATE admins SET password_hash = ${await hashPassword(password)}, password_changed_at = now() WHERE id = ${admin.id}`;
  await destroyAllSessions(admin.id, admin.sessionId);
  await audit(admin, { action: "password.change", entityType: "admin", entityId: admin.id });
  return { ok: true, message: "Password changed. Your other sessions were signed out." };
}

export async function revokeSession(sessionId: string): Promise<void> {
  const admin = await requireAdmin();
  await db()`DELETE FROM sessions WHERE id = ${sessionId}::uuid AND admin_id = ${admin.id}`;
  await audit(admin, { action: "session.revoke", entityType: "session", entityId: sessionId });
}

export async function revokeOtherSessions(): Promise<void> {
  const admin = await requireAdmin();
  await destroyAllSessions(admin.id, admin.sessionId);
  await audit(admin, { action: "session.revoke", entityType: "session", detail: { others: true } });
}
