import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";

/** 32 random bytes, base64url. Used for session cookies and one-time links. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256(value: string | Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}

export function sha256Hex(value: Buffer | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Keyed hash of an IP address. Raw IPs are never stored. */
export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const key = process.env.APP_SECRET || "dev-only-secret";
  return createHmac("sha256", key).update(ip).digest("base64url").slice(0, 32);
}
