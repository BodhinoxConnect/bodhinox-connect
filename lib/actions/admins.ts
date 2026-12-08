"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  createAdmin as createAdminRow,
  createResetLink as createResetLinkRow,
  deleteAdmin as deleteAdminRow,
  setAdminActive as setAdminActiveRow,
  setAdminRole as setAdminRoleRow,
  type ActionResult,
} from "@/lib/server/admins";
import { requireOwner } from "@/lib/server/auth";
import { site } from "@/content/site";

/** The origin the owner is using, so invite links work on previews and locally too. */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  if (!host) return site.url;
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const adminSchema = z.object({
  name: z.string().trim().min(2, "Enter a name of 2 to 80 characters.").max(80),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Enter a valid email address."),
  role: z.enum(["owner", "hr"]),
});

export async function createAdmin(input: unknown): Promise<ActionResult> {
  const owner = await requireOwner();
  const parsed = adminSchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false, message: "Some fields need attention.", fieldErrors: fe };
  }
  const res = await createAdminRow(owner, parsed.data, await origin());
  revalidatePath("/bodhidesk/admins");
  return res;
}

export async function createResetLink(id: string): Promise<ActionResult> {
  const owner = await requireOwner();
  return createResetLinkRow(owner, id, await origin());
}

export async function setAdminActive(id: string, active: boolean): Promise<ActionResult> {
  const owner = await requireOwner();
  const res = await setAdminActiveRow(owner, id, Boolean(active));
  revalidatePath("/bodhidesk/admins");
  return res;
}

export async function setAdminRole(id: string, role: string): Promise<ActionResult> {
  const owner = await requireOwner();
  if (role !== "owner" && role !== "hr") return { ok: false, message: "Unknown role." };
  const res = await setAdminRoleRow(owner, id, role);
  revalidatePath("/bodhidesk/admins");
  return res;
}

export async function deleteAdmin(id: string): Promise<ActionResult> {
  const owner = await requireOwner();
  const res = await deleteAdminRow(owner, id);
  revalidatePath("/bodhidesk/admins");
  return res;
}
