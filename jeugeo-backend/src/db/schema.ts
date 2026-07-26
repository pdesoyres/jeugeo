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

// An account: the credentials, nothing else. The e-mail is the unique key
// (matched case-insensitively); the password is stored hashed (scrypt) — never in
// clear. `legacyLogin` is the pre-e-mail pseudo: accounts created before the
// migration can still sign in with it until they claim an e-mail, at which point
// it is cleared. Both columns are nullable — Postgres treats NULLs as distinct,
// so the unique indexes accept any number of accounts that lack one of them.
//
// The physical table is still named "users" (renaming it would make drizzle-kit
// generate a destructive DROP/CREATE, and production migrates unattended at
// boot); only the TypeScript names carry the new vocabulary.
export const accounts = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email"),
    legacyLogin: text("login"),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_login_lower_idx").on(sql`lower(${t.legacyLogin})`),
    uniqueIndex("users_email_lower_idx").on(sql`lower(${t.email})`),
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
export type ProfileRow = typeof profiles.$inferSelect;
export type GameRow = typeof games.$inferSelect;
export type NewGameRow = typeof games.$inferInsert;
