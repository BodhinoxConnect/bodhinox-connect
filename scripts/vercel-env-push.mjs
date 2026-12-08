#!/usr/bin/env node
/**
 * Copies named keys from .env.local to the Vercel project's Production
 * environment, as sensitive values. Prints key names only, never values.
 *
 *   node scripts/vercel-env-push.mjs RESEND_API_KEY
 *   node scripts/vercel-env-push.mjs RESEND_API_KEY HIRING_NOTIFY_TO
 *
 * Vercel uses new values from the next deployment.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { confirm, requireTty } from "./lib/prompt.mjs";

requireTty();
const names = process.argv.slice(2).filter((a) => /^[A-Z][A-Z0-9_]*$/.test(a));
if (names.length === 0) {
  console.error("Name the keys to push, for example: node scripts/vercel-env-push.mjs RESEND_API_KEY");
  process.exit(1);
}
if (!existsSync(".env.local")) {
  console.error("No .env.local in this folder. Run this from the bodhinox-connect folder.");
  process.exit(1);
}

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const missing = names.filter((n) => !env[n]);
if (missing.length) {
  console.error(`Fill these in .env.local first: ${missing.join(", ")}`);
  process.exit(1);
}

if (!(await confirm(`Add ${names.join(", ")} to Vercel (Production)?`))) process.exit(0);
const shell = process.platform === "win32";
let failed = 0;
for (const name of names) {
  spawnSync("vercel", ["env", "rm", name, "production", "-y"], { shell, stdio: "ignore" });
  let res = spawnSync("vercel", ["env", "add", name, "production", "--sensitive"], { shell, input: env[name], stdio: ["pipe", "ignore", "pipe"] });
  if (res.status !== 0) res = spawnSync("vercel", ["env", "add", name, "production"], { shell, input: env[name], stdio: ["pipe", "ignore", "pipe"] });
  console.log(`  ${res.status === 0 ? "added " : "FAILED"} ${name}`);
  if (res.status !== 0) failed++;
}
console.log(failed ? "Some keys failed. Check that `vercel` is logged in." : "Done. Vercel uses these from the next deployment.");
process.exitCode = failed ? 1 : 0;
