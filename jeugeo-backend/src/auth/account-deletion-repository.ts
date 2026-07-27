import { eq, lt } from "drizzle-orm";
import { accountDeletions, type AccountDeletionRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for the pending account-deletion links. One row per account at most (a
// unique index says so), which is what makes "send me another link" a replacement
// rather than a second valid link — the twin of auth/password-reset-repository.ts.
//
// There is no `commit` function down here, unlike its twin: spending one of these
// links deletes the account, and the row hangs off that account by a cascading
// foreign key, so the link dies in the same statement as what it bought.

/**
 * Replace this account's pending deletion link with a new one, and sweep whatever
 * expired meanwhile. One transaction, so a failed insert can't leave the account
 * with no pending link at all.
 *
 * The sweep rides along here for the same reason it does on the two other kinds of
 * link: a row is only ever created from this function, so the table is tidied exactly
 * as often as it grows and the app needs no cron.
 */
export async function replaceDeletion(
  accountId: string,
  email: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(accountDeletions).where(lt(accountDeletions.expiresAt, new Date()));
    await tx.delete(accountDeletions).where(eq(accountDeletions.accountId, accountId));
    await tx.insert(accountDeletions).values({ accountId, email, tokenHash, expiresAt });
  });
}

/** The pending link a token belongs to. Looked up by digest — the token isn't stored. */
export async function findDeletionByHash(
  tokenHash: string,
): Promise<AccountDeletionRow | undefined> {
  const rows = await db
    .select()
    .from(accountDeletions)
    .where(eq(accountDeletions.tokenHash, tokenHash))
    .limit(1);
  return rows[0];
}

/** This account's pending link, if one is still waiting to be followed. */
export async function findDeletionForAccount(
  accountId: string,
): Promise<AccountDeletionRow | undefined> {
  const rows = await db
    .select()
    .from(accountDeletions)
    .where(eq(accountDeletions.accountId, accountId))
    .limit(1);
  return rows[0];
}

export async function deleteDeletion(id: string): Promise<void> {
  await db.delete(accountDeletions).where(eq(accountDeletions.id, id));
}

/**
 * Drop whatever link this account has pending. Used when the relay refuses the mail
 * that was carrying it: the row would otherwise sit there throttling the retry, and
 * a link nobody received is worth nothing to anyone.
 */
export async function deleteDeletionForAccount(accountId: string): Promise<void> {
  await db.delete(accountDeletions).where(eq(accountDeletions.accountId, accountId));
}
