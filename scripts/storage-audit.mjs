#!/usr/bin/env node
/**
 * Compares resume files in the bucket with the resumes table.
 *
 *   npm run storage:audit                      report only
 *   npm run storage:audit -- --delete-orphans  also delete files no application points to (asks first)
 *
 * Orphans can appear if an upload succeeded but the database write failed and the
 * clean-up also failed. Missing files mean a row points at a file that is gone.
 * Prints keys and counts only, never candidate details.
 */
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import postgres from "postgres";
import { confirm, describeDbUrl } from "./lib/prompt.mjs";

const need = ["DATABASE_URL", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
const missingEnv = need.filter((k) => !process.env[k]);
if (missingEnv.length) {
  console.error(`Missing ${missingEnv.join(", ")}. Run npm run env:setup first.`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const sql = postgres(url, { max: 1, ssl: local ? false : "require", onnotice: () => {} });
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
});
const Bucket = process.env.S3_BUCKET;

async function listAll(prefix) {
  const keys = [];
  let ContinuationToken;
  do {
    const res = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken }));
    for (const o of res.Contents ?? []) if (o.Key) keys.push(o.Key);
    ContinuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (ContinuationToken);
  return keys;
}

try {
  console.log(`Database: ${describeDbUrl(url)}`);
  console.log(`Bucket:   ${Bucket}`);
  const inBucket = new Set(await listAll("resumes/"));
  const inDb = new Set((await sql`SELECT object_key FROM resumes`).map((r) => r.object_key));

  const orphans = [...inBucket].filter((k) => !inDb.has(k));
  const missing = [...inDb].filter((k) => !inBucket.has(k));

  console.log(`\nFiles in bucket: ${inBucket.size}`);
  console.log(`Rows in resumes: ${inDb.size}`);
  console.log(`Orphan files (no application): ${orphans.length}`);
  for (const k of orphans) console.log(`  ${k}`);
  console.log(`Missing files (row without file): ${missing.length}`);
  for (const k of missing) console.log(`  ${k}`);

  if (process.argv.includes("--delete-orphans") && orphans.length) {
    if (await confirm(`\nDelete ${orphans.length} orphan file(s) from the bucket for good?`)) {
      for (let i = 0; i < orphans.length; i += 1000) {
        const chunk = orphans.slice(i, i + 1000);
        await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } }));
      }
      console.log("Deleted.");
    } else {
      console.log("Nothing deleted.");
    }
  }
  process.exitCode = missing.length ? 2 : 0;
} catch (err) {
  console.error("Audit failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
