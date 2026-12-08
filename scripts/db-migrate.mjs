#!/usr/bin/env node
/**
 * Applies db/migrations/*.sql in filename order. Each file runs in its own
 * transaction with its schema_migrations row. Forward-only: never edit an
 * applied file, add a new one.
 *
 *   npm run db:migrate          apply pending (asks first)
 *   npm run db:migrate -- --yes apply without asking
 *   npm run db:status           list applied and pending
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { confirm, describeDbUrl } from "./lib/prompt.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const args = new Set(process.argv.slice(2));
const url = process.env.DATABASE_URL;

if (!url) {
  console.error("DATABASE_URL is not set. Run npm run env:setup first.");
  process.exit(1);
}

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const sql = postgres(url, { max: 1, ssl: local ? false : "require", onnotice: () => {} });

try {
  console.log(`Database: ${describeDbUrl(url)}`);
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  await sql`SELECT pg_advisory_lock(727001)`;

  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const applied = new Set((await sql`SELECT name FROM schema_migrations`).map((r) => r.name));
  const pending = files.filter((f) => !applied.has(f));

  for (const f of files) console.log(`  ${applied.has(f) ? "applied" : "pending"}  ${f}`);

  if (args.has("--status") || pending.length === 0) {
    if (pending.length === 0) console.log("Nothing to apply.");
  } else if (args.has("--yes") || (await confirm(`Apply ${pending.length} migration(s)?`))) {
    for (const f of pending) {
      const body = await readFile(path.join(dir, f), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`INSERT INTO schema_migrations (name) VALUES (${f})`;
      });
      console.log(`  done     ${f}`);
    }
  } else {
    console.log("Cancelled.");
  }
} catch (err) {
  console.error(`Migration failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
} finally {
  await sql`SELECT pg_advisory_unlock(727001)`.catch(() => {});
  await sql.end();
}
