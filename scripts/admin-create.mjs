#!/usr/bin/env node
/**
 * Creates an owner account for the hiring panel (/bodhidesk), or resets an
 * admin's password. Run it yourself in your own terminal: the password is
 * typed with nothing shown and cannot be piped in.
 *
 *   npm run admin:create
 *   npm run admin:reset
 */
import postgres from "postgres";
import { hashPassword, passwordProblem } from "../lib/server/password.mjs";
import { ask, askHidden, confirm, describeDbUrl, requireTty } from "./lib/prompt.mjs";

requireTty();
const reset = process.argv.includes("--reset");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Run npm run env:setup first.");
  process.exit(1);
}

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const sql = postgres(url, { max: 1, ssl: local ? false : "require" });

async function askPassword(ctx) {
  for (;;) {
    const first = await askHidden("Password (12+ characters, hidden): ");
    const problem = passwordProblem(first, ctx);
    if (problem) {
      console.log(problem);
      continue;
    }
    const second = await askHidden("Type it again: ");
    if (first !== second) {
      console.log("The two passwords do not match. Try again.");
      continue;
    }
    return first;
  }
}

try {
  console.log(`Database: ${describeDbUrl(url)}`);
  if (!(await confirm(reset ? "Reset a password in this database?" : "Create an owner account in this database?"))) {
    console.log("Cancelled.");
    process.exit(0);
  }

  if (reset) {
    const email = (await ask("Admin email: ")).toLowerCase();
    const [admin] = await sql`SELECT id, name, email FROM admins WHERE email = ${email}`;
    if (!admin) throw new Error("No admin with that email.");
    const password = await askPassword({ email: admin.email, name: admin.name });
    const hash = await hashPassword(password);
    await sql.begin(async (tx) => {
      await tx`UPDATE admins SET password_hash = ${hash}, password_changed_at = now(), is_active = true WHERE id = ${admin.id}`;
      await tx`DELETE FROM sessions WHERE admin_id = ${admin.id}`;
      await tx`INSERT INTO admin_audit_log (admin_id, admin_email, action, entity_type, entity_id)
               VALUES (${admin.id}, ${admin.email}, 'admin.reset_cli', 'admin', ${admin.id})`;
    });
    console.log(`Password reset for ${admin.email}. All their sessions were signed out.`);
  } else {
    const name = await ask("Your name: ");
    if (name.length < 2 || name.length > 80) throw new Error("Name must be 2 to 80 characters.");
    const email = (await ask("Your email: ")).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("That email address does not look right.");
    const [exists] = await sql`SELECT 1 FROM admins WHERE email = ${email}`;
    if (exists) throw new Error("That email already has an account. Use npm run admin:reset instead.");
    const password = await askPassword({ email, name });
    const hash = await hashPassword(password);
    await sql.begin(async (tx) => {
      const [row] = await tx`INSERT INTO admins (email, name, role, password_hash, password_changed_at)
                             VALUES (${email}, ${name}, 'owner', ${hash}, now()) RETURNING id`;
      await tx`INSERT INTO admin_audit_log (admin_id, admin_email, action, entity_type, entity_id)
               VALUES (${row.id}, ${email}, 'admin.create_cli', 'admin', ${row.id})`;
    });
    console.log(`Owner account created for ${email}.`);
    console.log("Sign in at https://www.bodhinoxconnect.in/bodhidesk/login");
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}
