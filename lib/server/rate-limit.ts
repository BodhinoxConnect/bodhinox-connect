import "server-only";
import { asSql, db, type Q } from "./db";

export type Scope = "login_fail_email" | "login_fail_ip" | "setpw_ip" | "apply_ip" | "apply_email" | "contact_ip";

/** Window lengths and limits (section 18.4 of docs/careers-plan.md). */
export const LIMITS: Record<Scope, { max: number; windowSec: number }[]> = {
  login_fail_email: [{ max: 5, windowSec: 15 * 60 }],
  login_fail_ip: [{ max: 20, windowSec: 15 * 60 }],
  setpw_ip: [{ max: 10, windowSec: 60 * 60 }],
  apply_ip: [
    { max: 5, windowSec: 60 * 60 },
    { max: 20, windowSec: 24 * 60 * 60 },
  ],
  apply_email: [{ max: 10, windowSec: 24 * 60 * 60 }],
  contact_ip: [
    { max: 5, windowSec: 60 * 60 },
    { max: 20, windowSec: 24 * 60 * 60 },
  ],
};

/** True when the key has already used up any of its windows. */
export async function isLimited(scope: Scope, key: string | null): Promise<boolean> {
  if (!key) return false;
  const sql = db();
  for (const { max, windowSec } of LIMITS[scope]) {
    const [row] = await sql`
      SELECT count(*)::int AS n FROM rate_limit_hits
      WHERE scope = ${scope} AND key = ${key}
        AND created_at > now() - make_interval(secs => ${windowSec}::int)`;
    if (row.n >= max) return true;
  }
  return false;
}

export async function recordHit(scope: Scope, key: string | null, tx?: Q): Promise<void> {
  if (!key) return;
  const sql = tx ? asSql(tx) : db();
  await sql`INSERT INTO rate_limit_hits (scope, key) VALUES (${scope}, ${key})`;
  // Roughly one call in fifty sweeps out old rows.
  if (Math.random() < 0.02) {
    await db()`DELETE FROM rate_limit_hits WHERE created_at < now() - interval '2 days'`.catch(() => {});
  }
}
