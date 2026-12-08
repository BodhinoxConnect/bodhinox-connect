#!/usr/bin/env node
/**
 * One-time setup of the careers database and resume storage settings.
 * You paste three secret values from Railway; nothing is shown while you
 * paste. The script checks they work, writes .env.local (gitignored) and,
 * if you say yes, adds them to the Vercel project's Production environment.
 *
 *   npm run env:setup                  paste the values when asked
 *   npm run env:setup -- --from-file   read them from .env.local instead
 *                                      (DATABASE_URL, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import postgres from "postgres";
import { askHidden, confirm, describeDbUrl, requireTty } from "./lib/prompt.mjs";

requireTty();
const fromFile = process.argv.includes("--from-file");

/** KEY=value pairs from .env.local, quotes and whitespace removed. */
function readEnvFile() {
  if (!existsSync(".env.local")) return {};
  const out = {};
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const fileEnv = fromFile ? readEnvFile() : {};

// Not secret: where the bucket is. The keys to it are asked for below.
const BUCKET = {
  S3_ENDPOINT: "https://t3.storageapi.dev",
  S3_REGION: "auto",
  S3_BUCKET: "resumes-qki73uef0qvxoqm0u",
};

if (!fromFile) console.log(`
Open railway.com > project "bodhinox-connect-website".

1. Postgres > Variables > DATABASE_PUBLIC_URL > copy the value.
2. resumes (the bucket) > Credentials > copy Access Key ID, then Secret Access Key.

Paste each one when asked. Nothing is shown while you paste.
`);

const DATABASE_URL = fromFile ? fileEnv.DATABASE_URL ?? "" : await askHidden("DATABASE_PUBLIC_URL: ");
if (!/^postgres(ql)?:\/\//.test(DATABASE_URL)) {
  console.error(fromFile ? "Fill DATABASE_URL in .env.local with the postgresql:// URL first." : "That does not look like a postgresql:// URL.");
  process.exit(1);
}
if (/railway\.internal/.test(DATABASE_URL)) {
  console.error("That is the private URL. Copy DATABASE_PUBLIC_URL instead.");
  process.exit(1);
}
const S3_ACCESS_KEY_ID = fromFile ? fileEnv.S3_ACCESS_KEY_ID ?? "" : await askHidden("Bucket Access Key ID: ");
const S3_SECRET_ACCESS_KEY = fromFile ? fileEnv.S3_SECRET_ACCESS_KEY ?? "" : await askHidden("Bucket Secret Access Key: ");
if (!S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
  console.error(fromFile ? "Fill S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY in .env.local first." : "Both bucket keys are needed.");
  process.exit(1);
}

const values = {
  DATABASE_URL,
  ...BUCKET,
  S3_ACCESS_KEY_ID,
  S3_SECRET_ACCESS_KEY,
  APP_SECRET: fileEnv.APP_SECRET || randomBytes(32).toString("base64"),
};

process.stdout.write(`Checking the database (${describeDbUrl(DATABASE_URL)})... `);
const sql = postgres(DATABASE_URL, { max: 1, ssl: "require", connect_timeout: 15 });
try {
  await sql`SELECT 1`;
  console.log("OK");
} catch (err) {
  console.log("failed");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await sql.end();
}

process.stdout.write("Checking the bucket... ");
try {
  const s3 = new S3Client({
    endpoint: values.S3_ENDPOINT,
    region: values.S3_REGION,
    credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  await s3.send(new HeadBucketCommand({ Bucket: values.S3_BUCKET }));
  console.log("OK");
} catch (err) {
  console.log("failed");
  console.error(err instanceof Error ? err.name || err.message : err);
  process.exit(1);
}

// Merge into .env.local, replacing only these keys.
const file = ".env.local";
const keep = existsSync(file)
  ? readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((line) => line && !Object.keys(values).some((k) => line.startsWith(`${k}=`)))
  : [];
writeFileSync(file, [...keep, ...Object.entries(values).map(([k, v]) => `${k}=${v}`)].join("\n") + "\n");
console.log(`Wrote ${file}.`);

if (await confirm("Add these to Vercel (Production) too?")) {
  const shell = process.platform === "win32";
  for (const [name, value] of Object.entries(values)) {
    spawnSync("vercel", ["env", "rm", name, "production", "-y"], { shell, stdio: "ignore" });
    let res = spawnSync("vercel", ["env", "add", name, "production", "--sensitive"], {
      shell,
      input: value,
      stdio: ["pipe", "ignore", "pipe"],
    });
    if (res.status !== 0) {
      res = spawnSync("vercel", ["env", "add", name, "production"], { shell, input: value, stdio: ["pipe", "ignore", "pipe"] });
    }
    console.log(`  ${res.status === 0 ? "added " : "FAILED"} ${name}`);
  }
  console.log("Vercel uses these from the next deployment.");
}
