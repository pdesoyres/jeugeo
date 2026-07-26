import { and, asc, eq, sql } from "drizzle-orm";
import { authMethods, type AuthMethodRow } from "../db/schema.ts";
import { db } from "../db/client.ts";

// Data access for sign-in methods (see db/schema.ts). Nothing here decides
// anything: the rules — never remove the last method, one method per provider —
// live in auth/methods.ts.
//
// An external identity is only ever looked up by (provider, subject). There is
// deliberately no findMethodByEmail: `email` is display material, and resolving an
// identity through it would make a changed e-mail at the provider a way in.

/** Resolve an external identity. The pair is unique base-wide. */
export async function findMethod(
  provider: string,
  subject: string,
): Promise<AuthMethodRow | undefined> {
  const rows = await db
    .select()
    .from(authMethods)
    .where(and(eq(authMethods.provider, provider), eq(authMethods.subject, subject)))
    .limit(1);
  return rows[0];
}

/** The account's password method, or undefined when it signs in through an IdP only. */
export async function findPasswordMethod(accountId: string): Promise<AuthMethodRow | undefined> {
  const rows = await db
    .select()
    .from(authMethods)
    .where(and(eq(authMethods.accountId, accountId), eq(authMethods.provider, "password")))
    .limit(1);
  return rows[0];
}

/** Every method of an account, oldest first. */
export async function listMethods(accountId: string): Promise<AuthMethodRow[]> {
  return db
    .select()
    .from(authMethods)
    .where(eq(authMethods.accountId, accountId))
    .orderBy(asc(authMethods.createdAt));
}

export interface NewMethod {
  accountId: string;
  provider: string;
  subject: string;
  secret?: string | null;
  email?: string | null;
  label?: string | null;
  lastUsedAt?: Date | null;
}

/**
 * Add a method. Both unique indexes can reject it — the identity already belongs to
 * an account, or this account already has a method with this provider — and callers
 * map those to their own 409 (see routes/auth.ts `signupConflict`).
 */
export async function insertMethod(method: NewMethod): Promise<AuthMethodRow> {
  const rows = await db.insert(authMethods).values(method).returning();
  return rows[0]!;
}

/** (Re)define the account's password, creating the method if it had none. */
export async function upsertPasswordMethod(accountId: string, hash: string): Promise<void> {
  await db
    .insert(authMethods)
    .values({ accountId, provider: "password", subject: accountId, secret: hash })
    .onConflictDoUpdate({
      target: [authMethods.accountId, authMethods.provider],
      set: { secret: hash },
    });
}

/** What {@link deleteMethodUnlessLast} settled on; auth/methods.ts turns it into an error. */
export type RemoveOutcome = "deleted" | "not_linked" | "last_method";

/**
 * Remove a method unless it is the account's last one. Counting and deleting must
 * be atomic, so the whole thing runs in one transaction behind a row lock on the
 * account: two concurrent removals would otherwise each see two methods and leave
 * the account with none.
 */
export async function deleteMethodUnlessLast(
  accountId: string,
  provider: string,
): Promise<RemoveOutcome> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select "id" from "users" where "id" = ${accountId} for update`);

    const rows = await tx
      .select({ id: authMethods.id, provider: authMethods.provider })
      .from(authMethods)
      .where(eq(authMethods.accountId, accountId));

    const target = rows.find((r) => r.provider === provider);
    if (!target) return "not_linked";
    if (rows.length <= 1) return "last_method";

    await tx.delete(authMethods).where(eq(authMethods.id, target.id));
    return "deleted";
  });
}

/** Refresh what an IdP told us this time round: display fields and last use. */
export async function touchMethod(
  id: string,
  fields: { email?: string | null; label?: string | null },
): Promise<void> {
  await db
    .update(authMethods)
    .set({ ...fields, lastUsedAt: new Date() })
    .where(eq(authMethods.id, id));
}
