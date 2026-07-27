import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { RoundData } from "../domain.ts";

// An account: an identity, nothing else. The e-mail is the unique key (matched
// case-insensitively) and the way an account is addressed; *how* one proves to own
// it lives in `authMethods`. `legacyLogin` is the pre-e-mail pseudo: accounts
// created before the migration can still sign in with it until they claim an
// e-mail, at which point it is cleared. Both columns are nullable — Postgres treats
// NULLs as distinct, so the unique indexes accept any number of accounts that lack
// one of them.
//
// `emailVerifiedAt` is when someone proved to read that address, by following the
// link we mailed to it (or by signing in through an IdP that vouched for it). Until
// then the address is *claimed*, not owned: it reserves the key, but the account
// can't reach the game routes, and an IdP link is allowed to overwrite it.
//
// The physical table is still named "users" (renaming it would make drizzle-kit
// generate a destructive DROP/CREATE, and production migrates unattended at
// boot); only the TypeScript names carry the new vocabulary.
export const accounts = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    legacyLogin: text("login"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_login_lower_idx").on(sql`lower(${t.legacyLogin})`),
    uniqueIndex("users_email_lower_idx").on(sql`lower(${t.email})`),
  ],
);

// One way of signing into an account. A password is a method like any other, so
// "how many ways are left?" and "never remove the last one" are a plain count(*)
// with no special case. An account can therefore have no password at all (created
// through Google or GitHub), or several methods at once.
//
// Resolving an external identity goes through `(provider, subject)` and nothing
// else: both halves are immutable and never reassigned by the provider, whereas an
// e-mail can change hands. `email` here is display material — it must never appear
// in an authentication WHERE clause. E-mail uniqueness stays where it always was,
// on `users_email_lower_idx`.
export const authMethods = pgTable(
  "auth_methods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    /** "password" | "google" | "github" (see auth/methods.ts). */
    provider: text("provider").notNull(),
    /**
     * The immutable identifier at the provider: Google's `sub`, GitHub's numeric
     * `id`. For a password it is the account id — stable and, unlike the e-mail,
     * never rewritten.
     */
    subject: text("subject").notNull(),
    /** scrypt hash for a password; null for an external identity. */
    secret: text("secret"),
    /** The provider's verified e-mail. Display only — never an authentication key. */
    email: text("email"),
    /** What the account screen shows (a handle, an e-mail). Nullable. */
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    // The business key: one external identity belongs to exactly one account, and
    // is never moved or merged.
    uniqueIndex("auth_methods_provider_subject_idx").on(t.provider, t.subject),
    // At most one method per provider per account, which is what lets the API
    // address a method by its provider name and never expose an identity id.
    uniqueIndex("auth_methods_account_provider_idx").on(t.accountId, t.provider),
    index("auth_methods_account_idx").on(t.accountId),
  ],
);

// A pending proof that someone reads the address an account claimed: the activation
// link we mailed, waiting to be followed. At most one row per account — asking for
// another link replaces it, so the previous one dies at once — and the row is
// deleted the moment it is used or the address changes.
//
// Only the token's sha256 lives here: the link that went out is a bearer credential,
// and a leaked backup must not be one. `email` is the address the link proves, so a
// link mailed to an address the account has since changed can be told apart from one
// that still applies.
export const emailVerifications = pgTable(
  "email_verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    /** sha256 hex of the token in the link. The token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("email_verifications_token_idx").on(t.tokenHash),
    // One pending link per account, enforced rather than merely intended.
    uniqueIndex("email_verifications_account_idx").on(t.accountId),
  ],
);

// A pending password reset: the link we mailed to an account that forgot its
// password, waiting to be spent. Same shape and same rules as the activation link
// above, for the same reason — it is a bearer credential, so only its sha256 lives
// here, one row per account (asking again replaces it), and it is deleted the
// moment it is used.
//
// `email` is the address it was mailed to. A link only ever goes to an address the
// account has *proved*, so this column is what makes the link die if that key moves
// afterwards: it would then be proving something about a mailbox nobody vouched for.
export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    /** sha256 hex of the token in the link. The token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("password_resets_token_idx").on(t.tokenHash),
    // One pending link per account: asking for another kills the previous one.
    uniqueIndex("password_resets_account_idx").on(t.accountId),
  ],
);

// A pending account deletion: the link we mailed to an account that asked to leave,
// waiting to be spent. The third link of the same family as the two above, and built
// exactly the same way — only its sha256 lives here, one row per account (asking
// again replaces it), and it is deleted the moment it is used.
//
// What it buys is the opposite of the others: following it destroys the account, its
// profiles and every game they played. Which is why it exists at all — asking is done
// from a signed-in screen, and *confirming* is done from the mailbox that keys the
// account, so neither an unlocked device nor a stolen session is enough on its own.
//
// `email` is the address it went to, and the account's key at the time. If that key
// moves or stops being proved the link dies unspent: it would then be a mailbox
// nobody vouched for holding the power to erase everything.
//
// The row needs no explicit clean-up when it is spent: it hangs off the account by a
// cascading foreign key, so deleting the account takes the link with it.
export const accountDeletions = pgTable(
  "account_deletions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    /** sha256 hex of the token in the link. The token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("account_deletions_token_idx").on(t.tokenHash),
    // One pending link per account: asking for another kills the previous one.
    uniqueIndex("account_deletions_account_idx").on(t.accountId),
  ],
);

// A player within an account — one account, several profiles (family style). The
// name is what the leaderboard shows and is unique across the whole base (matched
// case-insensitively), and the game options belong to the profile so everyone in
// the family gets their own difficulty.
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    attempts: integer("attempts").notNull().default(3),
    lockSolved: boolean("lock_solved").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("profiles_name_lower_idx").on(sql`lower(${t.name})`),
    index("profiles_account_idx").on(t.accountId),
  ],
);

// An open session: one row per device signed into an account. The cookie holds
// nothing but a reference to this row, which is what makes a session *revocable* —
// deleting the row signs that device out at once, wherever it is. A self-contained
// cookie never could: it is a fact the browser holds, and nothing can take back.
//
// The token in the cookie is a bearer credential like the pending links above, and
// is treated the same: 32 random bytes, only their sha256 here, looked up by digest.
//
// `authAt` is when the account last authenticated — the freshness a step-up asks for
// (see auth/session.ts). It lives here rather than in the cookie, so switching
// profile, the thing that rewrites a session most often, no longer has to carry it
// over by hand. `lastSeenAt` and `expiresAt` slide together, at most once an hour, so
// a session in daily use never expires under its owner and one left alone for a month
// does.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    /** The profile playing on this device. Null until one is picked — and again if it is deleted. */
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    /** sha256 hex of the token in the cookie. The token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    /** When the account last proved who it is, on this device. */
    authAt: timestamp("auth_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /**
     * Who opened it, for a "signed-in devices" screen: what one recognises one's own
     * phone by. Both are **sealed** (AES-256-GCM under a key derived from
     * SESSION_SECRET — see auth/session-crypto.ts) rather than stored as they came:
     * an IP address says where somebody lives, a user agent is half a fingerprint,
     * and neither is ever matched or filtered on, only shown back to the account they
     * belong to. So the same bargain the token hashes make — a stolen dump alone
     * yields nothing — applies to the only personal data these rows carry.
     */
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [
    uniqueIndex("sessions_token_idx").on(t.tokenHash),
    // "Sign every device out" — what spending a reset link does — is one delete here.
    index("sessions_account_idx").on(t.accountId),
    index("sessions_expires_idx").on(t.expiresAt),
  ],
);

// A finished game, owned by a profile. Aggregates are stored for cheap querying;
// `rounds` keeps the raw per-round data so any new stat can be recomputed.
export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    playedAt: timestamp("played_at", { withTimezone: true }).notNull().defaultNow(),
    mode: text("mode").notNull(), // continent or mode key
    kind: text("kind").notNull(), // "find" | "place"
    score: integer("score").notNull(),
    found: integer("found").notNull(),
    total: integer("total").notNull(),
    perfect: integer("perfect").notNull(),
    wrong: integer("wrong").notNull(),
    avgTimeMs: integer("avg_time_ms").notNull(),
    avgDistKm: integer("avg_dist_km"), // place mode only; null otherwise
    durationMs: integer("duration_ms").notNull(),
    rounds: jsonb("rounds").$type<RoundData[]>().notNull(),
  },
  (t) => [index("games_profile_idx").on(t.profileId), index("games_mode_idx").on(t.mode)],
);

export type AccountRow = typeof accounts.$inferSelect;
export type AuthMethodRow = typeof authMethods.$inferSelect;
export type EmailVerificationRow = typeof emailVerifications.$inferSelect;
export type PasswordResetRow = typeof passwordResets.$inferSelect;
export type AccountDeletionRow = typeof accountDeletions.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
export type GameRow = typeof games.$inferSelect;
export type NewGameRow = typeof games.$inferInsert;
