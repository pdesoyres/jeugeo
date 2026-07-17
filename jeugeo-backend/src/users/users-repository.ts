import { eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { users, type UserRow } from "../db/schema.ts";

// Data access for the users table. Logins are matched case-insensitively (the
// unique index is on lower(login)).

export async function findUserByLogin(login: string): Promise<UserRow | undefined> {
  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.login}) = lower(${login})`)
    .limit(1);
  return rows[0];
}

export async function findUserById(id: string): Promise<UserRow | undefined> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0];
}

export async function createUser(login: string, passwordHash: string): Promise<UserRow> {
  const rows = await db.insert(users).values({ login, passwordHash }).returning();
  return rows[0]!;
}

export async function updateUserOptions(
  id: string,
  attempts: number,
  lockSolved: boolean,
): Promise<void> {
  await db.update(users).set({ attempts, lockSolved }).where(eq(users.id, id));
}

export async function deleteUser(id: string): Promise<void> {
  await db.delete(users).where(eq(users.id, id));
}
