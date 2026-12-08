import { getResumeForDownload } from "@/lib/server/applications";
import { audit } from "@/lib/server/audit";
import { getAdmin } from "@/lib/server/auth";
import { fileSafeName } from "@/lib/careers/format";
import { presignGet } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/**
 * GET /bodhidesk/files/resumes/:applicationId[?mode=open]
 * Checks the session, logs the download, then redirects to a 60 second signed link.
 * "open" shows PDFs in the browser; Word files always download.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return Response.redirect(new URL("/bodhidesk/login", request.url), 303);

  const { id } = await params;
  const r = await getResumeForDownload(id);
  if (!r) return new Response("This resume is not available. It may have been deleted.", { status: 404, headers: noStore });

  const open = new URL(request.url).searchParams.get("mode") === "open" && r.file_type === "pdf";
  const filename = `${fileSafeName(r.full_name)}-${r.ref_code}.${r.file_type}`;
  const url = await presignGet(r.object_key, { filename, inline: open, contentType: r.content_type });

  await audit(admin, { action: open ? "resume.open" : "resume.download", entityType: "resume", entityId: r.id, entityLabel: r.ref_code });

  return new Response(null, { status: 302, headers: { ...noStore, Location: url, "Referrer-Policy": "no-referrer" } });
}
