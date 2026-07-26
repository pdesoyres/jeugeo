import { eq, lt } from "drizzle-orm";
import { accounts, emailVerifications, type EmailVerificationRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for the pending activation links. One row per account at most (a
// unique index says so), which is what makes "ask for another link" a replacement
// rather than a second valid link.

/**
 * Replace this account's pending link with a new one, and sweep whatever expired
 * meanwhile. Both happen in one transaction so a failed insert can't leave the
 * account with no pending link at all.
 *
 * The sweep rides along here rather than on a schedule: an activation link is only
 * ever created from this function, so the table is tidied exactly as often as it
 * grows, and the app needs no cron.
 */
export async function replaceVerification(
  accountId: string,
  email: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(emailVerifications).where(lt(emailVerifications.expiresAt, new Date()));
    await tx.delete(emailVerifications).where(eq(emailVerifications.accountId, accountId));
    await tx.insert(emailVerifications).values({ accountId, email, tokenHash, expiresAt });
  });
}

/** The pending link a token belongs to. Looked up by digest — the token isn't stored. */
export async function findVerificationByHash(
  tokenHash: string,
): Promise<EmailVerificationRow | undefined> {
  const rows = await db
    .select()
    .from(emailVerifications)
    .where(eq(emailVerifications.tokenHash, tokenHash))
    .limit(1);
  return rows[0];
}

/** This account's pending link, if it is still waiting for one. */
export async function findVerificationForAccount(
  accountId: string,
): Promise<EmailVerificationRow | undefined> {
  const rows = await db
    .select()
    .from(emailVerifications)
    .where(eq(emailVerifications.accountId, accountId))
    .limit(1);
  return rows[0];
}

export async function deleteVerification(id: string): Promise<void> {
  await db.delete(emailVerifications).where(eq(emailVerifications.id, id));
}

/**
 * Mark the address proved and retire the old pseudo, then drop the link that proved
 * it: single-use, and in the same transaction as what it bought. Deliberately
 * narrow — it only fires on the account the link named.
 */
export async function commitVerification(verificationId: string, accountId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(accounts)
      .set({ emailVerifiedAt: new Date(), legacyLogin: null })
      .where(eq(accounts.id, accountId));
    await tx.delete(emailVerifications).where(eq(emailVerifications.id, verificationId));
  });
}
