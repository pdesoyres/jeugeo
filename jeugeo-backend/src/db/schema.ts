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

// Registered players. `login` is the credential and the display name; matched
// case-insensitively (unique index on lower(login)). Game options live here too,
// one row per user. The password is stored hashed (scrypt) — never in clear.
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    login: text("login").notNull(),
    passwordHash: text("password_hash").notNull(),
    attempts: integer("attempts").notNull().default(3),
    lockSolved: boolean("lock_solved").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_login_lower_idx").on(sql`lower(${t.login})`)],
);

// A finished game, owned by a user. Aggregates are stored for cheap querying;
// `rounds` keeps the raw per-round data so any new stat can be recomputed.
export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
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
  (t) => [index("games_user_idx").on(t.userId), index("games_mode_idx").on(t.mode)],
);

export type UserRow = typeof users.$inferSelect;
export type GameRow = typeof games.$inferSelect;
export type NewGameRow = typeof games.$inferInsert;
