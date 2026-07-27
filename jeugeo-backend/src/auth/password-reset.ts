import { createHash, randomBytes } from "node:crypto";
import { findAccountByEmail, findAccountById } from "../accounts/accounts-repository.ts";
import { config } from "../config.ts";
import { mailEnabled, sendPasswordChangedEmail, sendPasswordResetEmail } from "../mail/mailer.ts";
import { getLogger } from "../lib/logger.ts";
import { findPasswordMethod } from "./methods-repository.ts";
import { hashPassword } from "./password.ts";
import {
  commitReset,
  deleteReset,
  findResetByHash,
  findResetForAccount,
  replaceReset,
} from "./password-reset-repository.ts";

// Getting back into an account whose password is forgotten. Built on the same
// mechanism as the activation link (auth/email-verification.ts) — 32 random bytes,
// only their sha256 stored, one row per account, single-use, short-lived — because
// the token in the link is a bearer credential in exactly the same way. It is bound
// to the account *and* to the address it was mailed to, so a link survives no longer
// than the key it was sent to.
//
// Three conditions decide whether anything is sent at all, and none of them is ever
// reported (see {@link requestPasswordReset}):
//
//   · the address belongs to an account — obviously;
//   · that address is **proved** (`emailVerifiedAt`), because a reset link grants
//     entry to the account and must only ever land in a mailbox somebody vouched
//     for. An account that never followed its activation link has no way in to
//     recover: it has that very link instead, and asking for another is a click away;
//   · the account **signs in with a password**. There is nothing to reset otherwise,
//     and handing a first password to whoever reads the mailbox would be a way around
//     the step-up that `POST /account/password` demands for exactly that operation.
//
// Spending a link then mails the account to say its password changed
// ({@link notifyPasswordChanged}) — the counterweight to the whole mechanism, and the
// only thing that reaches the owner when the mailbox and the account are no longer
// the same person's.
//
// What this deliberately does not do is end the sessions already open elsewhere:
// sessions are self-contained signed cookies with no server-side store, so there is
// nothing to revoke. Resetting locks nobody out but the thief's *next* sign-in.

const log = getLogger("password-reset");

/**
 * How long a link stays good. Half the activation link's hour: this one is strictly
 * more powerful — it opens the account rather than confirming an address — and it is
 * asked for by somebody sitting in front of their mailbox, not fetched hours later.
 */
const TTL_S = 30 * 60;

/** How often the same account may have a reset link mailed to it. */
const REQUEST_COOLDOWN_S = 60;

/** What became of a reset link being spent. */
export type ResetOutcome =
  | { ok: true; accountId: string }
  | { ok: false; code: "reset_invalid" | "reset_expired" };

/** The digest a token is stored and looked up by — see auth/email-verification.ts. */
function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mail a reset link to `email`, if every condition above holds. Answers nothing
 * either way, and the route it serves says the same sentence whatever happened:
 * "an account exists at this address" is precisely what a stranger typing addresses
 * into the form would be after.
 *
 * Which is also why the send is detached rather than awaited — an answer that takes
 * an SMTP round-trip longer when the account exists would tell that stranger just as
 * plainly — and why being throttled is silence rather than a 429: one a minute per
 * account, so a held-down button can't flood a mailbox that isn't the sender's.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const account = await findAccountByEmail(email);
  if (!account?.email || !account.emailVerifiedAt) return;
  if (!(await findPasswordMethod(account.id))) return;
  if ((await resetCooldown(account.id)) > 0) return;

  // base64url: it travels in a query string, so nothing in it needs escaping.
  const token = randomBytes(32).toString("base64url");
  await replaceReset(account.id, account.email, digest(token), new Date(Date.now() + TTL_S * 1000));

  // Absolute by necessity — it is followed from a mail client — and pointing at the
  // frontend rather than at us: unlike an activation link, following it *is* not the
  // operation, typing a new password on the screen it opens is.
  const link = `${config.auth.publicBaseUrl}/password/reset?token=${token}`;
  void sendPasswordResetEmail(account.email, link).catch((err: unknown) => {
    log.error({ err, account: account.id }, "Could not send the password reset e-mail");
  });
  log.info({ account: account.id }, "Password reset link sent");
}

/**
 * Say, to the address the account is keyed by, that its password just changed.
 *
 * This is the counterweight to everything the mechanism above concedes: a reset link
 * turns control of a mailbox into control of the account, and this notice is the only
 * thing that reaches the owner when the two are not the same person. It grants
 * nothing and asks nothing — it points at the screen that mails another link, so the
 * answer to "that wasn't me" is to take the password straight back.
 *
 * Detached and never awaited: the password *has* changed, the caller is answering a
 * visitor who is waiting for nothing else, and a relay that hiccups must not turn a
 * successful reset into a failure. Skipped outright on a server with no relay — a
 * possibility even here, since only asking for a link goes through `requireMail`.
 */
function notifyPasswordChanged(accountId: string, email: string): void {
  if (!mailEnabled()) return;
  const link = `${config.auth.publicBaseUrl}/password/forgot`;
  void sendPasswordChangedEmail(email, link).catch((err: unknown) => {
    log.error({ err, account: accountId }, "Could not send the password change notice");
  });
}

/** Seconds still to wait before this account may be mailed another link, or 0. */
async function resetCooldown(accountId: string): Promise<number> {
  const pending = await findResetForAccount(accountId);
  if (!pending) return 0;
  const elapsed = (Date.now() - pending.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(REQUEST_COOLDOWN_S - elapsed));
}

/**
 * Spend a reset link: the account's password becomes `password`, and the link dies.
 * Everything that isn't an expiry reads the same from outside — an unknown token, a
 * token for a vanished account, one for an account that has since dropped its
 * password — because the difference would only ever tell a stranger something about a
 * token they don't hold.
 *
 * The three conditions of {@link requestPasswordReset} are all re-checked here: the
 * link may have been waiting in a mailbox while the account changed its address,
 * linked a Google identity over an unproved one, or removed its password.
 */
export async function consumePasswordReset(token: string, password: string): Promise<ResetOutcome> {
  const invalid = { ok: false, code: "reset_invalid" } as const;

  const pending = await findResetByHash(digest(token));
  if (!pending) return invalid;

  if (pending.expiresAt.getTime() <= Date.now()) {
    await deleteReset(pending.id);
    return { ok: false, code: "reset_expired" };
  }

  const account = await findAccountById(pending.accountId);
  if (!account) return invalid;

  // The key moved on, or stopped being proved: this link was mailed to prove control
  // of an address that is no longer the one identifying the account.
  if (
    !account.email ||
    !account.emailVerifiedAt ||
    account.email.toLowerCase() !== pending.email.toLowerCase()
  ) {
    await deleteReset(pending.id);
    return invalid;
  }

  // Resetting a password, never granting a first one: an account that dropped its
  // password meanwhile gets one back through /account/password, behind a step-up.
  if (!(await findPasswordMethod(account.id))) {
    await deleteReset(pending.id);
    return invalid;
  }

  await commitReset(pending.id, account.id, await hashPassword(password));
  log.info({ account: account.id }, "Password reset");
  notifyPasswordChanged(account.id, account.email);
  return { ok: true, accountId: account.id };
}
