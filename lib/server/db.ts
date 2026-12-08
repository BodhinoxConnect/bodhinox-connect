import "server-only";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { requireEnv } from "./env";

/**
 * One postgres.js pool per server process, created on first use (never at
 * import time, so `next build` does not connect). Kept on globalThis so dev
 * hot reload does not open a new pool on every edit.
 */
const g = globalThis as unknown as { __bxSql?: Sql };

export function db(): Sql {
  if (!g.__bxSql) {
    const url = requireEnv("DATABASE_URL");
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    g.__bxSql = postgres(url, {
      max: 3,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: local ? false : "require",
      onnotice: () => {},
    });
  }
  return g.__bxSql;
}

/** True for a unique-constraint violation, optionally on one named constraint. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; constraint_name?: string };
  return e?.code === "23505" && (!constraint || e.constraint_name === constraint);
}

/** A pool or a transaction: helpers that run inside sql.begin take this. */
export type Q = Sql | TransactionSql;
/** Narrows a pool-or-transaction to something callable as a tagged template. */
export const asSql = (q: Q) => q as Sql;
