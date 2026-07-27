import { eq, lt } from "drizzle-orm";
import { authMethods, passwordResets, type PasswordResetRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for the pending password-reset links. One row per account at most (a
// unique index says so), which is what makes "send me another link" a replacement
// rather than a second valid link — the twin of auth/email-verification-repository.ts.

/**
 * Replace this account's pending reset link with a new one, and sweep whatever
 * expired meanwhile. One transaction, so a failed insert can't leave the account
 * with no pending link at all.
 *
 * The sweep rides along here for the same reason it does on the activation links: a
 * reset link is only ever created from this function, so the table is tidied exactly
 * as often as it grows and the app needs no cron.
 */
export async function replaceReset(
  accountId: string,
  email: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(passwordResets).where(lt(passwordResets.expiresAt, new Date()));
    await tx.delete(passwordResets).where(eq(passwordResets.accountId, accountId));
    await tx.insert(passwordResets).values({ accountId, email, tokenHash, expiresAt });
  });
}

/** The pending link a token belongs to. Looked up by digest — the token isn't stored. */
export async function findResetByHash(tokenHash: string): Promise<PasswordResetRow | undefined> {
  const rows = await db
    .select()
    .from(passwordResets)
    .where(eq(passwordResets.tokenHash, tokenHash))
    .limit(1);
  return rows[0];
}

/** This account's pending link, if one is still waiting to be followed. */
export async function findResetForAccount(
  accountId: string,
): Promise<PasswordResetRow | undefined> {
  const rows = await db
    .select()
    .from(passwordResets)
    .where(eq(passwordResets.accountId, accountId))
    .limit(1);
  return rows[0];
}

export async function deleteReset(id: string): Promise<void> {
  await db.delete(passwordResets).where(eq(passwordResets.id, id));
}

/**
 * Spend a reset link: the new password takes effect and the link dies, in the same
 * transaction as what it bought — single-use, rather than single-use-if-nothing-fails.
 * That is also why the write is here instead of going through
 * `upsertPasswordMethod`: the two statements have to share a transaction.
 *
 * An upsert rather than an update, even though the caller has just checked that the
 * password method exists: the check and the write are not atomic, and re-creating a
 * method removed in between is strictly safer than silently writing nothing.
 */
export async function commitReset(
  resetId: string,
  accountId: string,
  passwordHash: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(authMethods)
      .values({ accountId, provider: "password", subject: accountId, secret: passwordHash })
      .onConflictDoUpdate({
        target: [authMethods.accountId, authMethods.provider],
        set: { secret: passwordHash },
      });
    await tx.delete(passwordResets).where(eq(passwordResets.id, resetId));
  });
}
