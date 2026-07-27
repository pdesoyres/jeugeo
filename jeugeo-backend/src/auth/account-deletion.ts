import { createHash, randomBytes } from "node:crypto";
import { deleteAccount, findAccountById } from "../accounts/accounts-repository.ts";
import { config } from "../config.ts";
import { sendAccountDeletionEmail } from "../mail/mailer.ts";
import { getLogger } from "../lib/logger.ts";
import {
  deleteDeletion,
  deleteDeletionForAccount,
  findDeletionByHash,
  findDeletionForAccount,
  replaceDeletion,
} from "./account-deletion-repository.ts";

// Leaving for good: the account, its profiles, their games, records and options, and
// every session it was open on. It is the one irreversible thing the app can do, so
// it takes **two keys** rather than one — and this module is the second.
//
// The first is the screen: asking for a link needs a session on the account and a
// recent authentication (routes/account.ts). The second is the mailbox: the address
// keying the account has to be read for the link to be followed. A stolen session on
// an unlocked device holds one of them and destroys nothing; whoever asked without
// meaning to has only to ignore the mail, and the link expires by itself.
//
// The mechanism is the one the activation and reset links already use — 32 random
// bytes, only their sha256 stored, one row per account, single-use, short-lived —
// because the token in the link is a bearer credential in exactly the same way. The
// difference is what it buys, and nothing that follows the link is asked for: which
// is why the link points at a *screen* that asks (see the frontend's
// <gq-delete-account>), never at an endpoint that deletes on a GET. A mail client
// that prefetches links must not be able to erase an account.
//
// No word goes out once the account is gone. The mail asking to confirm is already
// the notice — it reaches the owner before anything is destroyed, at a moment when
// ignoring it is a complete defence — and a notice afterwards would announce
// something nobody can do anything about, to an address that no longer names an
// account here.

const log = getLogger("account-deletion");

/**
 * How long a link stays good. The same 30 minutes as a reset link, and for the same
 * reason: it is asked for by somebody sitting in front of their mailbox, and left
 * lying in an archived one it would stay a way to erase an account.
 */
const TTL_S = 30 * 60;

/** How often the same account may have a deletion link mailed to it. */
export const REQUEST_COOLDOWN_S = 60;

/** What became of a deletion link being spent. */
export type DeletionOutcome =
  | { ok: true; accountId: string }
  | { ok: false; code: "deletion_invalid" | "deletion_expired" };

/** The digest a token is stored and looked up by — see auth/email-verification.ts. */
function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mail this account the link that would delete it, replacing any link still pending.
 * The caller has already established that the address is the account's *proved* one:
 * an unproved address is not a confirmation channel, it is merely a claim.
 *
 * Throws whatever the relay throws — nothing durable has happened as far as the
 * visitor is concerned, so the screen says the mail did not go out and offers to
 * ask again. The row goes with the failure, or the throttle would answer that very
 * retry with "an e-mail was just sent" about a mail nobody ever received.
 */
export async function requestAccountDeletion(accountId: string, email: string): Promise<void> {
  // base64url: it travels in a query string, so nothing in it needs escaping.
  const token = randomBytes(32).toString("base64url");
  await replaceDeletion(accountId, email, digest(token), new Date(Date.now() + TTL_S * 1000));

  // Absolute by necessity — it is followed from a mail client — and pointing at the
  // frontend rather than at us, like the reset link and unlike the activation one:
  // following it is not the operation, confirming on the screen it opens is.
  const link = `${config.auth.publicBaseUrl}/account/delete/confirm?token=${token}`;
  try {
    await sendAccountDeletionEmail(email, link);
  } catch (err: unknown) {
    await deleteDeletionForAccount(accountId);
    throw err;
  }
  log.info({ account: accountId }, "Account deletion link sent");
}

/** Seconds still to wait before this account may be mailed another link, or 0. */
export async function deletionCooldown(accountId: string): Promise<number> {
  const pending = await findDeletionForAccount(accountId);
  if (!pending) return 0;
  const elapsed = (Date.now() - pending.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(REQUEST_COOLDOWN_S - elapsed));
}

/**
 * Spend a deletion link: the account and everything hanging off it are gone, and the
 * link with them (the row cascades). Everything that isn't an expiry reads the same
 * from outside — an unknown token, a token for an account already deleted, one whose
 * address has moved on — because the difference would only ever tell a stranger
 * something about a token they don't hold.
 *
 * The condition the request was granted on is re-checked here, since the link may
 * have been waiting in a mailbox while the account changed hands: the address it went
 * to must still be the account's key, and must still be proved.
 */
export async function consumeAccountDeletion(token: string): Promise<DeletionOutcome> {
  const invalid = { ok: false, code: "deletion_invalid" } as const;

  const pending = await findDeletionByHash(digest(token));
  if (!pending) return invalid;

  if (pending.expiresAt.getTime() <= Date.now()) {
    await deleteDeletion(pending.id);
    return { ok: false, code: "deletion_expired" };
  }

  const account = await findAccountById(pending.accountId);
  if (!account) return invalid;

  // The key moved on, or stopped being proved: this link was mailed to a mailbox that
  // no longer speaks for the account, and it is not going to erase it.
  if (
    !account.email ||
    !account.emailVerifiedAt ||
    account.email.toLowerCase() !== pending.email.toLowerCase()
  ) {
    await deleteDeletion(pending.id);
    return invalid;
  }

  await deleteAccount(account.id);
  log.info({ account: account.id }, "Account deleted from a mailed link");
  return { ok: true, accountId: account.id };
}
