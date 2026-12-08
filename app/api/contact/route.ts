import { z } from "zod";
import { hashIp } from "@/lib/server/crypto";
import { contactEnquiryEmail, isEmailConfigured, sendEmail } from "@/lib/server/email";
import { isDbConfigured } from "@/lib/server/env";
import { isLimited, recordHit } from "@/lib/server/rate-limit";
import { clientInfoFrom, isSameOrigin } from "@/lib/server/request";

export const dynamic = "force-dynamic";

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const line = (max: number) => z.string().trim().max(max).refine((v) => !CONTROL.test(v) && !/[\r\n]/.test(v));

const schema = z.object({
  name: line(80).pipe(z.string().min(2)),
  email: z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/),
  phone: line(30).optional().default(""),
  company: line(120).optional().default(""),
  teamSize: line(40).optional().default(""),
  message: z.string().trim().min(10).max(4000).refine((v) => !CONTROL.test(v)),
  consent: z.literal(true),
  _gotcha: z.string().optional(),
});

/**
 * POST /api/contact (JSON). Emails the enquiry to contact@ with Reply-To set to
 * the visitor, so replying in the GoDaddy mailbox answers them directly.
 * Nothing is stored apart from a hashed-IP rate-limit row.
 */
export async function POST(request: Request) {
  if (!isEmailConfigured()) return json(503, { error: "not_configured" });
  if (!isSameOrigin(request)) return json(403, { error: "forbidden" });
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) return json(413, { error: "too_large" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "bad_json" });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return json(422, { error: "validation" });
  const d = parsed.data;
  if (d._gotcha) return json(200, { ok: true }); // bot: pretend it worked

  const ipHash = hashIp(clientInfoFrom(request).ip);
  if (isDbConfigured()) {
    if (await isLimited("contact_ip", ipHash).catch(() => false)) return json(429, { error: "rate_limited" });
    await recordHit("contact_ip", ipHash).catch(() => {});
  }

  const ok = await sendEmail(contactEnquiryEmail(d));
  return ok ? json(200, { ok: true }) : json(502, { error: "send_failed" });
}
