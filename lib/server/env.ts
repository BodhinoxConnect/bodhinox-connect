import "server-only";

/** Server-only settings for the careers database and resume storage. */

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function isStorageConfigured(): boolean {
  return Boolean(
    process.env.S3_ENDPOINT &&
      process.env.S3_REGION &&
      process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
  );
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const isProduction = process.env.NODE_ENV === "production";
export const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
