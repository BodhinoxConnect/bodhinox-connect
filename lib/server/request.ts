import "server-only";
import { headers } from "next/headers";

export type ClientInfo = { ip: string | null; userAgent: string | null };

function fromHeaders(h: Headers): ClientInfo {
  const forwarded = h.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0].trim() : h.get("x-real-ip");
  const ua = h.get("user-agent");
  return { ip: ip || null, userAgent: ua ? ua.slice(0, 400) : null };
}

/** For Server Functions and pages. */
export async function clientInfo(): Promise<ClientInfo> {
  return fromHeaders(await headers());
}

/** For Route Handlers. */
export function clientInfoFrom(request: Request): ClientInfo {
  return fromHeaders(request.headers);
}

/** Origin header must be present and match the host the request came to. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
