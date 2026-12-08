import { buildCandidateEmail, INTERVIEW_EMAILS, STATUS_EMAILS, type CandidateEmailKind } from "@/lib/server/applications";
import { getAdmin } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

const kinds: readonly string[] = [...STATUS_EMAILS, ...INTERVIEW_EMAILS];

/**
 * GET /bodhidesk/files/email-preview/:applicationId?kind=…[&interview=…]
 * Shows the exact email the candidate would get. Sends nothing.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return Response.redirect(new URL("/bodhidesk/login", request.url), 303);
  const { id } = await params;
  const q = new URL(request.url).searchParams;
  const kind = q.get("kind") ?? "";
  if (!kinds.includes(kind)) return new Response("Unknown email.", { status: 400 });
  const built = await buildCandidateEmail(id, kind as CandidateEmailKind, q.get("interview"));
  if (!built.ok) return new Response(built.message, { status: 409, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(built.mail.html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
    },
  });
}
