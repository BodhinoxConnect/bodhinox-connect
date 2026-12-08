/**
 * Password hashing with Node's built-in scrypt. Used by the app and by the
 * terminal scripts, so it is plain JavaScript with JSDoc types.
 *
 * Stored format: scrypt$N$r$p$<salt b64>$<hash b64>
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

const N = 2 ** 17;
const R = 8;
const P = 1;
const KEYLEN = 32;
const MAXMEM = 256 * 1024 * 1024;

/**
 * @param {string} password
 * @param {Buffer} salt
 * @param {number} n
 * @param {number} r
 * @param {number} p
 * @returns {Promise<Buffer>}
 */
function scrypt(password, salt, n, r, p) {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/**
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

/**
 * @param {string} password
 * @param {string | null | undefined} stored
 * @returns {Promise<{ ok: boolean, needsRehash: boolean }>}
 */
export async function verifyPassword(password, stored) {
  const parts = (stored || DUMMY_HASH).split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return { ok: false, needsRehash: false };
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  let key;
  try {
    key = await scrypt(password, Buffer.from(saltB64, "base64"), Number(n), Number(r), Number(p));
  } catch {
    return { ok: false, needsRehash: false };
  }
  const ok = Boolean(stored) && key.length === expected.length && timingSafeEqual(key, expected);
  return { ok, needsRehash: ok && (Number(n) < N || Number(r) !== R || Number(p) !== P) };
}

/** A real hash of a random value, so an unknown email costs the same time as a known one. */
export const DUMMY_HASH =
  "scrypt$131072$8$1$3Gk4WmKQ0eE5o6y4lJm2Yw==$6q1w0m9mH8r1Xc2c7p0dQm1yq7mVb1h9Zk3V0bF3yY8=";

const COMMON = new Set(
  `password password1 password123 123456789012 1234567890123 qwertyuiop12 qwerty123456 iloveyou1234 admin1234567
  welcome12345 letmein12345 changeme1234 passwordpassword 111111111111 000000000000 abcdefghijkl abc123abc123
  bodhinox1234 bodhinoxconnect bodhidesk1234 india1234567 password@123 Password@123 Admin@123456`
    .split(/\s+/)
    .map((s) => s.toLowerCase()),
);

/**
 * Returns an error message, or null when the password is acceptable.
 * @param {string} password
 * @param {{ email?: string, name?: string }} [ctx]
 */
export function passwordProblem(password, ctx = {}) {
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return "This password is too common. Choose another.";
  if (ctx.email && lower === ctx.email.toLowerCase()) return "The password cannot be your email address.";
  if (ctx.name && lower === ctx.name.toLowerCase()) return "The password cannot be your name.";
  if (/^(.)\1+$/.test(password)) return "The password cannot be one repeated character.";
  return null;
}
