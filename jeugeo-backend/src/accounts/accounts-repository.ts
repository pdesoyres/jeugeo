import { eq, sql } from "drizzle-orm";
import { accounts, type AccountRow, profiles, type ProfileRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for accounts (the physical table is still named "users", see
// db/schema.ts). E-mails and legacy pseudos are both matched case-insensitively
// (the unique indexes are on lower(...)).

export async function findAccountByEmail(email: string): Promise<AccountRow | undefined> {
  const rows = await db
    .select()
    .from(accounts)
    .where(sql`lower(${accounts.email}) = lower(${email})`)
    .limit(1);
  return rows[0];
}

/** Accounts created before the e-mail migration can still sign in with their pseudo. */
export async function findAccountByLegacyLogin(login: string): Promise<AccountRow | undefined> {
  const rows = await db
    .select()
    .from(accounts)
    .where(sql`lower(${accounts.legacyLogin}) = lower(${login})`)
    .limit(1);
  return rows[0];
}

export async function findAccountById(id: string): Promise<AccountRow | undefined> {
  const rows = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
  return rows[0];
}

/**
 * Sign-up: an account is never useful without a player, so the account and its
 * first profile are created in one transaction (a unique violation on either the
 * e-mail or the profile name rolls the whole thing back).
 */
export async function createAccountWithProfile(
  email: string,
  passwordHash: string,
  profileName: string,
): Promise<{ account: AccountRow; profile: ProfileRow }> {
  return db.transaction(async (tx) => {
    const account = (await tx.insert(accounts).values({ email, passwordHash }).returning())[0]!;
    const profile = (
      await tx.insert(profiles).values({ accountId: account.id, name: profileName }).returning()
    )[0]!;
    return { account, profile };
  });
}

/**
 * Attach an e-mail to a legacy account and retire its pseudo: from now on the
 * account signs in with the e-mail only (the pseudo lives on as a profile name).
 */
export async function claimEmail(id: string, email: string): Promise<void> {
  await db.update(accounts).set({ email, legacyLogin: null }).where(eq(accounts.id, id));
}

/** Delete an account; its profiles and their games cascade. */
export async function deleteAccount(id: string): Promise<void> {
  await db.delete(accounts).where(eq(accounts.id, id));
}
