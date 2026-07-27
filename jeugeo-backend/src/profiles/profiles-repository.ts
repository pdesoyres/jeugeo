import { and, asc, eq, sql } from "drizzle-orm";
import { profiles, type ProfileRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for profiles — the players inside an account. Names are unique
// across the whole base and matched case-insensitively (unique index on
// lower(name)), because a profile name is the identity shown on the leaderboard.

/** An account's profiles, oldest first (the first one is the account's original player). */
export async function listProfiles(accountId: string): Promise<ProfileRow[]> {
  return db
    .select()
    .from(profiles)
    .where(eq(profiles.accountId, accountId))
    .orderBy(asc(profiles.createdAt));
}

/** A profile, but only if it belongs to `accountId` (so ids can't be borrowed). */
export async function findProfileForAccount(
  id: string,
  accountId: string,
): Promise<ProfileRow | undefined> {
  const rows = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, id), eq(profiles.accountId, accountId)))
    .limit(1);
  return rows[0];
}

export async function isNameTaken(name: string, exceptId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(sql`lower(${profiles.name}) = lower(${name})`)
    .limit(1);
  const row = rows[0];
  return row !== undefined && row.id !== exceptId;
}

/** What {@link createProfileUnlessFull} settled on; routes/profiles.ts turns it into an error. */
export type CreateOutcome = ProfileRow | "too_many";

/**
 * Create a profile unless the account already holds `max` of them. Counting and
 * inserting must be atomic, so the whole thing runs in one transaction behind a row
 * lock on the account — the same lock `deleteMethodUnlessLast` takes (see
 * auth/methods-repository.ts), and for the same reason: concurrent creations would
 * otherwise each read the count before any of them had inserted, and every one of
 * them would carry the account past the ceiling.
 *
 * The name is still the unique index's business: a violation rolls the transaction
 * back and reaches the caller, which maps it (see routes/auth.ts `signupConflict`).
 */
export async function createProfileUnlessFull(
  accountId: string,
  name: string,
  max: number,
): Promise<CreateOutcome> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select "id" from "users" where "id" = ${accountId} for update`);

    const held = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.accountId, accountId));
    if (held.length >= max) return "too_many";

    const rows = await tx.insert(profiles).values({ accountId, name }).returning();
    return rows[0]!;
  });
}

export async function renameProfile(id: string, name: string): Promise<void> {
  await db.update(profiles).set({ name }).where(eq(profiles.id, id));
}

export async function updateProfileOptions(
  id: string,
  attempts: number,
  lockSolved: boolean,
): Promise<void> {
  await db.update(profiles).set({ attempts, lockSolved }).where(eq(profiles.id, id));
}

/** Delete a profile; its games cascade. */
export async function deleteProfile(id: string): Promise<void> {
  await db.delete(profiles).where(eq(profiles.id, id));
}
