import { eq, sql } from "drizzle-orm";
import { accounts, type AccountRow, authMethods, profiles, type ProfileRow } from "../db/schema.ts";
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
 * Sign-up: an account is never useful without a player, so the account, its
 * password (a sign-in method like any other) and its first profile are created in
 * one transaction — a unique violation on the e-mail or the profile name rolls the
 * whole thing back.
 */
export async function createAccountWithProfile(
  email: string,
  passwordHash: string,
  profileName: string,
): Promise<{ account: AccountRow; profile: ProfileRow }> {
  return db.transaction(async (tx) => {
    const account = (await tx.insert(accounts).values({ email }).returning())[0]!;
    await tx.insert(authMethods).values({
      accountId: account.id,
      provider: "password",
      subject: account.id,
      secret: passwordHash,
    });
    const profile = (
      await tx.insert(profiles).values({ accountId: account.id, name: profileName }).returning()
    )[0]!;
    return { account, profile };
  });
}

/**
 * Sign-up through an IdP: the e-mail comes from the provider, so there is nothing
 * left to ask — no password, and no profile yet. The client lands on the profile
 * screen right after, and the session ladder in the frontend sends it back there
 * until it creates one.
 */
export async function createAccountWithIdentity(
  email: string,
  identity: { provider: string; subject: string; label: string | null },
): Promise<AccountRow> {
  return db.transaction(async (tx) => {
    const account = (await tx.insert(accounts).values({ email }).returning())[0]!;
    await tx.insert(authMethods).values({
      accountId: account.id,
      provider: identity.provider,
      subject: identity.subject,
      email,
      label: identity.label,
      lastUsedAt: new Date(),
    });
    return account;
  });
}

/**
 * Attach an e-mail to a legacy account and retire its pseudo: from now on the
 * account signs in with the e-mail only (the pseudo lives on as a profile name).
 */
export async function claimEmail(id: string, email: string): Promise<void> {
  await db.update(accounts).set({ email, legacyLogin: null }).where(eq(accounts.id, id));
}

/**
 * Link an external identity to a legacy account *and* let the provider's address
 * finish its migration, in one transaction: a legacy account has no e-mail, so
 * linking alone would leave it stuck on the "claim your e-mail" screen. If the
 * address turns out to belong to someone else, the unique index rejects it and
 * nothing is linked either.
 */
export async function linkIdentityAndClaimEmail(
  accountId: string,
  email: string,
  identity: { provider: string; subject: string; label: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(authMethods).values({
      accountId,
      provider: identity.provider,
      subject: identity.subject,
      email,
      label: identity.label,
      lastUsedAt: new Date(),
    });
    await tx.update(accounts).set({ email, legacyLogin: null }).where(eq(accounts.id, accountId));
  });
}

/** Delete an account; its profiles and their games cascade. */
export async function deleteAccount(id: string): Promise<void> {
  await db.delete(accounts).where(eq(accounts.id, id));
}
