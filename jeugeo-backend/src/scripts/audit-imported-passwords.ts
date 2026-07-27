import { and, eq, isNotNull } from "drizzle-orm";
import { verifyPassword } from "../auth/password.ts";
import { db } from "../db/client.ts";
import { accounts, authMethods, profiles } from "../db/schema.ts";

// Read-only audit for the accounts the old import script created. That script gave
// every migrated account a password equal to its pseudo — the same string it wrote
// to `users.login` and to the account's first profile name, which the leaderboard
// publishes. So the password of those accounts is public, and this counts how many
// still carry it.
//
//   node --env-file=../.env.local src/scripts/audit-imported-passwords.ts
//
// It reads and prints; it changes nothing. What to do about what it finds depends on
// the two classes it separates, because they do not have the same way back in:
//
//   - "pseudo"  — `users.login` is still set, so the account never claimed an
//                 e-mail. Anyone who reads a profile name off the leaderboard can
//                 sign in as it (identifier = password = pseudo). These are also the
//                 accounts that CANNOT recover on their own: /auth/password/forgot
//                 demands a verified address they do not have, so deleting their
//                 password method locks the real owner out for good. Reach them by
//                 hand, or accept that trade knowingly.
//   - "email"   — the account claimed and proved an address, so `login` is null and
//                 the pseudo no longer signs in. The password is still a public
//                 string, but an attacker must also know the address. These are safe
//                 to remediate: delete the password method and the owner sets a new
//                 one through the reset link.
//
// Verification is scrypt, one derivation per candidate, so this is deliberately slow
// on a large base — it is a one-off.

type Class = "pseudo" | "email";

const rows = await db
  .select({
    accountId: accounts.id,
    login: accounts.legacyLogin,
    secret: authMethods.secret,
  })
  .from(authMethods)
  .innerJoin(accounts, eq(accounts.id, authMethods.accountId))
  .where(and(eq(authMethods.provider, "password"), isNotNull(authMethods.secret)));

// The pseudo the import used is `users.login` while the account still has one, and
// otherwise the name of a profile it created — the same string, kept by the first
// profile after `commitVerification` cleared the login. So both are candidates.
const names = await db
  .select({ accountId: profiles.accountId, name: profiles.name })
  .from(profiles);
const namesByAccount = new Map<string, string[]>();
for (const { accountId, name } of names) {
  namesByAccount.set(accountId, [...(namesByAccount.get(accountId) ?? []), name]);
}

const checked = await Promise.all(
  rows.map(async (row) => {
    const candidates = [row.login, ...(namesByAccount.get(row.accountId) ?? [])].filter(
      (name): name is string => name !== null,
    );
    const verdicts = await Promise.all(
      candidates.map((candidate) => verifyPassword(candidate, row.secret ?? "")),
    );
    const matched = candidates[verdicts.indexOf(true)];
    if (matched === undefined) return null;
    const klass: Class = row.login === null ? "email" : "pseudo";
    return { accountId: row.accountId, klass, matched };
  }),
);

const found = checked.filter((f) => f !== null);

const byPseudo = found.filter((f) => f.klass === "pseudo");
const byEmail = found.filter((f) => f.klass === "email");

console.log(`password methods examined: ${rows.length}`);
console.log(`still carrying the imported password: ${found.length}`);
console.log(`  reachable by pseudo alone (no verified e-mail, no reset path): ${byPseudo.length}`);
console.log(`  reachable only with the address (verified, can reset): ${byEmail.length}`);

for (const f of found) {
  // The matched string is the account's own public name, not a secret this reveals.
  console.log(`${f.klass}\t${f.accountId}\t${f.matched}`);
}

process.exit(0);
