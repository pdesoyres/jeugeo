import { createHash, randomBytes } from "node:crypto";
import { findAccountById } from "../accounts/accounts-repository.ts";
import { config } from "../config.ts";
import { sendVerificationEmail } from "../mail/mailer.ts";
import { getLogger } from "../lib/logger.ts";
import {
  commitVerification,
  deleteVerification,
  findVerificationByHash,
  findVerificationForAccount,
  replaceVerification,
} from "./email-verification-repository.ts";

// Proving that someone reads the address an account claimed. The rules live here;
// the rows move in email-verification-repository.ts, and the message goes out
// through mail/mailer.ts.
//
// The token in the link IS the credential — whoever holds it can activate that
// account — so it is treated as one: 32 random bytes, never stored (only its
// sha256), single-use, and short-lived. It is bound to one account *and* to the
// address that account held when it went out, so a link mailed to an address since
// corrected can no longer prove anything.

const log = getLogger("email-verification");

/**
 * How long a link stays good. An hour: long enough to fetch a mail and click it,
 * short enough that a link left lying in an archived mailbox stops being a way in.
 * Expiring is not a dead end — the screen it lands back on mails another one, and
 * an account can always sign in to reach that screen.
 */
const TTL_S = 60 * 60;

/** How often the same account may ask for another link. */
export const RESEND_COOLDOWN_S = 1;

/** What became of a click on an activation link. */
export type VerificationOutcome =
  | { ok: true; accountId: string }
  | { ok: false; code: "verification_invalid" | "verification_expired" };

/**
 * The digest a token is stored and looked up by. The lookup being a plain index
 * equality is fine here, unlike a password check: what it compares is already the
 * digest of 256 random bits, so there is no low-entropy secret for a timing oracle
 * to walk towards.
 */
function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mail this account a fresh link proving `email`, replacing any link still pending.
 * Absolute by necessity — it is followed from a mail client, so it is built from
 * PUBLIC_BASE_URL like the OAuth redirect_uri, and never from the Host header.
 *
 * Throws whatever the relay throws: a caller that has already created something
 * durable should catch it and let the visitor ask again, rather than fail a sign-up
 * that did happen.
 */
export async function sendVerification(accountId: string, email: string): Promise<void> {
  // base64url: it travels in a query string, so nothing in it needs escaping.
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_S * 1000);
  await replaceVerification(accountId, email, digest(token), expiresAt);
  const link = `${config.auth.publicBaseUrl}/api/auth/verify?token=${token}`;
  await sendVerificationEmail(email, link);
}

/**
 * Seconds still to wait before this account may ask for another link, or 0 when it
 * may ask now. Guards nothing but the mailbox: without it, a held-down button turns
 * the app into a way of flooding someone else's inbox.
 */
export async function resendCooldown(accountId: string): Promise<number> {
  const pending = await findVerificationForAccount(accountId);
  if (!pending) return 0;
  const elapsed = (Date.now() - pending.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(RESEND_COOLDOWN_S - elapsed));
}

/**
 * Spend an activation link: the address it names becomes proved, the account's old
 * pseudo is retired, and the link dies. Everything that isn't a success reads the
 * same from outside — an unknown token and a token for a vanished account are both
 * `verification_invalid` — because the difference would only ever tell a stranger
 * something about a token they don't hold.
 */
export async function consumeVerification(token: string): Promise<VerificationOutcome> {
  const invalid = { ok: false, code: "verification_invalid" } as const;

  const pending = await findVerificationByHash(digest(token));
  if (!pending) return invalid;

  if (pending.expiresAt.getTime() <= Date.now()) {
    await deleteVerification(pending.id);
    return { ok: false, code: "verification_expired" };
  }

  const account = await findAccountById(pending.accountId);
  if (!account) return invalid;

  // The address moved on since this link went out (a typo corrected, an IdP linked):
  // it proves an address the account no longer claims, so it proves nothing.
  if (!account.email || account.email.toLowerCase() !== pending.email.toLowerCase()) {
    await deleteVerification(pending.id);
    return invalid;
  }

  // Already proved — by an IdP link, or by this very link on another device. Nothing
  // left to do, and saying "invalid" would be a lie the visitor can do nothing about.
  if (account.emailVerifiedAt) {
    await deleteVerification(pending.id);
    return { ok: true, accountId: account.id };
  }

  await commitVerification(pending.id, account.id);
  log.info({ account: account.id }, "E-mail address verified");
  return { ok: true, accountId: account.id };
}
