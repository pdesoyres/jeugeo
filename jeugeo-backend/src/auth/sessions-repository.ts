import { and, desc, eq, gt, lt } from "drizzle-orm";
import { type NewSessionRow, sessions, type SessionRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for the open sessions. Unlike the pending links next door there is no
// "one row per account": an account is signed in on as many devices as it likes, and
// that is precisely what a revocable session is for — being able to name one of them
// and end it.
//
// Ending *all* of them is not here but in auth/password-reset-repository.ts, where
// spending a reset link does it in the same transaction as the new password: the two
// have to commit together, or taking a password back would leave a thief signed in.

/**
 * Open a session, and sweep whatever expired meanwhile. The sweep rides along here
 * for the same reason it does on the pending links: a session is only ever created
 * from this function, so the table is tidied exactly as often as it grows and the app
 * needs no cron. One transaction, so a failed insert leaves nothing half-done.
 */
export async function createSession(values: NewSessionRow): Promise<SessionRow> {
  return db.transaction(async (tx) => {
    await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    return (await tx.insert(sessions).values(values).returning())[0]!;
  });
}

/**
 * Open a session under a token that may already have one — the legacy-cookie
 * adoption, and only that (see auth/session.ts). Its token is derived from the
 * cookie rather than drawn at random, so the several requests a browser fires at
 * once all converge on the same row instead of each leaving one behind.
 *
 * Answers undefined only if the row is inserted by a racing request and deleted
 * before this one reads it back — vanishingly rare, and "not signed in" is the safe
 * reading of it.
 */
export async function adoptSession(values: NewSessionRow): Promise<SessionRow | undefined> {
  const inserted = await db
    .insert(sessions)
    .values(values)
    .onConflictDoNothing({ target: sessions.tokenHash })
    .returning();
  return inserted[0] ?? (await findSessionByHash(values.tokenHash));
}

/** The session a cookie names. Looked up by digest — the token isn't stored. */
export async function findSessionByHash(tokenHash: string): Promise<SessionRow | undefined> {
  const rows = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
  return rows[0];
}

/** Slide a session forward: still in use, so still alive. */
export async function touchSession(id: string, expiresAt: Date): Promise<void> {
  await db.update(sessions).set({ lastSeenAt: new Date(), expiresAt }).where(eq(sessions.id, id));
}

/** Record that this device just authenticated again, which reopens the step-up window. */
export async function setSessionAuthAt(id: string, authAt: Date): Promise<void> {
  await db.update(sessions).set({ authAt }).where(eq(sessions.id, id));
}

/** Switch the profile playing on this device. Not an authentication: `authAt` is untouched. */
export async function setSessionProfileId(id: string, profileId: string | null): Promise<void> {
  await db.update(sessions).set({ profileId }).where(eq(sessions.id, id));
}

/**
 * Every session of an account, most recently seen first — what the "Appareils"
 * screen lists. Expired ones are excluded rather than shown as dead rows: they are
 * swept when the next session opens, and until then they are nothing anyone can act
 * on.
 */
export async function listSessionsForAccount(accountId: string): Promise<SessionRow[]> {
  return db
    .select()
    .from(sessions)
    .where(and(eq(sessions.accountId, accountId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastSeenAt));
}

/** End one session — this device signing out. */
export async function deleteSession(id: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, id));
}

/**
 * End one session of *this* account, and say whether there was one. Scoped by
 * account in the statement itself rather than by a lookup beforehand: it is what
 * makes "not mine" and "gone" the same answer, and neither of them a way of learning
 * that somebody else's session id exists.
 */
export async function deleteSessionOfAccount(id: string, accountId: string): Promise<boolean> {
  const gone = await db
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.accountId, accountId)))
    .returning({ id: sessions.id });
  return gone.length > 0;
}
