import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

// Password hashing with Node's built-in scrypt (no native dependency). The stored
// value is self-describing — `scrypt$<saltHex>$<hashHex>` — so parameters can
// evolve without a schema change. Verification is constant-time.

const scryptAsync = promisify(scrypt);
const KEY_LEN = 64;
const SALT_LEN = 16;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/**
 * A valid hash whose password nobody knows (it is random and thrown away). Verifying
 * against it costs exactly what a real check costs, which is the point: see
 * {@link verifyPasswordOrDecoy}.
 */
const DECOY_HASH = await hashPassword(randomBytes(32).toString("hex"));

/**
 * Check a password against a hash that may not exist — an unknown e-mail, or an
 * account that signs in through Google only and has no password at all. Both cases
 * still pay for a full scrypt derivation, so the response time doesn't tell an
 * attacker which e-mails have an account and which accounts have no password.
 */
export async function verifyPasswordOrDecoy(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  return verifyPassword(password, stored ?? DECOY_HASH);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltHex, hashHex] = stored.split("$");
  if (algo !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const derived = (await scryptAsync(
    password,
    Buffer.from(saltHex, "hex"),
    expected.length,
  )) as Buffer;
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
