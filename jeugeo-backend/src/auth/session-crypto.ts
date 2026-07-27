import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { config } from "../config.ts";

// Sealing the only personal data a session row carries: the IP address and the user
// agent it was opened from (see db/schema.ts). They exist so an account can recognise
// its own devices on a list and end the one it doesn't recognise — they are never
// matched, filtered or joined on, only handed back to the account they belong to. So
// there is no reason for them to sit in the clear, and one good reason not to: a
// stolen dump would otherwise say where every player lives.
//
// AES-256-GCM, a fresh 96-bit nonce per value, and the tag verified on the way out —
// so a value that was tampered with reads as absent rather than as something else.
//
// **A sealed value names the key that sealed it**, which is what makes the keys
// rotatable: the head of the list encrypts, the whole list decrypts, and yesterday's
// rows keep opening under the key behind it. See SESSION_ENCRYPTION_KEYS in
// config.ts, and "Rotating the key" in CLAUDE.md for the two-step procedure.
//
// Deriving each key with HKDF rather than using the configured secret as one means
// the secret can be any length and any alphabet, and that this use of it is domain
// separated from anything else the same string might ever sign.

/** `id -> 32-byte key`, in configured order: the first is the one that seals. */
const KEYS = new Map(
  config.auth.encryptionKeys.map(({ id, secret }) => [
    id,
    Buffer.from(hkdfSync("sha256", secret, "", "jeugeo/session-fingerprint", 32)),
  ]),
);

/** The key values are sealed under. Never undefined: the key list is never empty. */
const CURRENT = config.auth.encryptionKeys[0]!.id;

/**
 * Encrypt a value for storage, under the current key. Null in, null out — there is
 * nothing to hide about nothing, and a row that knows nothing about a device says so
 * by holding null rather than an encrypted empty string.
 */
export function seal(plain: string | null | undefined): string | null {
  if (!plain) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", KEYS.get(CURRENT)!, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url"));
  return [CURRENT, ...parts].join(".");
}

/**
 * Read one back, under whichever key it names. Answers null for anything that isn't
 * intact and ours — a truncated value, one sealed under a key that has since been
 * retired, one somebody edited in the database — because a device line that cannot be
 * trusted is better missing than invented. Which is also what makes dropping a
 * rotated-out key a cosmetic loss rather than a failure.
 */
export function unseal(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const [id, iv, tag, body] = sealed.split(".");
  if (!id || !iv || !tag || body === undefined) return null;
  const key = KEYS.get(id);
  if (!key) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
