import { eq, sql } from "drizzle-orm";
import {
  accounts,
  type AccountRow,
  authMethods,
  emailVerifications,
  profiles,
  type ProfileRow,
} from "../db/schema.ts";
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
 *
 * The e-mail arrives *claimed, not proved*: `emailVerifiedAt` stays null until
 * someone follows the link mailed to it, and until then the account reaches nothing
 * of the game (see auth/guards.ts). It does hold the address against the unique
 * index from this moment on — the price of the account existing early enough to own
 * a session, a profile and a pending link.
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
    // Verified on the spot: the provider only ever hands us an address it declares
    // verified (see routes/oauth.ts), which is the same proof our own link buys.
    const account = (
      await tx.insert(accounts).values({ email, emailVerifiedAt: new Date() }).returning()
    )[0]!;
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
 * Claim an address for an account that has none yet (a legacy one) or that hasn't
 * proved the one it holds. It is only *claimed*: `emailVerifiedAt` stays null, and
 * the old pseudo deliberately stays too — until the link mailed to the new address
 * is followed, it is the only thing that address's owner can still sign in with, so
 * a typo here must not be able to lock an account out of itself.
 */
export async function setPendingEmail(id: string, email: string): Promise<void> {
  await db.update(accounts).set({ email, emailVerifiedAt: null }).where(eq(accounts.id, id));
}

/**
 * Link an external identity to an account whose address isn't proved *and* let that
 * address be the provider's, in one transaction. Two cases meet here, and they are
 * the same case: a legacy account has no e-mail at all, and an account waiting on an
 * activation link has one nobody has vouched for. Either way the provider's verified
 * address takes over as the account's key and settles it on the spot — no link to
 * follow, nothing left pending. If the address turns out to belong to someone else,
 * the unique index rejects it and nothing is linked either.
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
    await tx
      .update(accounts)
      .set({ email, emailVerifiedAt: new Date(), legacyLogin: null })
      .where(eq(accounts.id, accountId));
    // Whatever link was still pending proves an address nobody needs proved now.
    await tx.delete(emailVerifications).where(eq(emailVerifications.accountId, accountId));
  });
}

/** Delete an account; its profiles and their games cascade. */
export async function deleteAccount(id: string): Promise<void> {
  await db.delete(accounts).where(eq(accounts.id, id));
}
