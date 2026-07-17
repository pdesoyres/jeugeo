import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { games, type GameRow } from "../db/schema.ts";
import type { GameDto, RoundData } from "../domain.ts";

// Data access for the games table, plus the cross-user aggregates (leaderboard,
// records) computed in SQL.

/** A game to persist — everything the client reports, minus the server-set id/date. */
export type NewGame = Omit<GameDto, "id" | "date">;

function toDto(row: GameRow): GameDto {
  return {
    id: row.id,
    date: row.playedAt.getTime(),
    continent: row.mode,
    kind: row.kind,
    score: row.score,
    found: row.found,
    total: row.total,
    perfect: row.perfect,
    wrong: row.wrong,
    avgTimeMs: row.avgTimeMs,
    avgDistKm: row.avgDistKm,
    durationMs: row.durationMs,
    rounds: row.rounds,
  };
}

export async function insertGame(userId: string, g: NewGame): Promise<GameDto> {
  const rows = await db
    .insert(games)
    .values({
      userId,
      mode: g.continent,
      kind: g.kind,
      score: g.score,
      found: g.found,
      total: g.total,
      perfect: g.perfect,
      wrong: g.wrong,
      avgTimeMs: g.avgTimeMs,
      avgDistKm: g.avgDistKm,
      durationMs: g.durationMs,
      rounds: g.rounds as RoundData[],
    })
    .returning();
  return toDto(rows[0]!);
}

/** All of a user's games, most recent first. */
export async function listGamesByUser(userId: string): Promise<GameDto[]> {
  const rows = await db
    .select()
    .from(games)
    .where(eq(games.userId, userId))
    .orderBy(desc(games.playedAt));
  return rows.map(toDto);
}

export interface LeaderboardEntry {
  login: string;
  value: number; // raw best score per mode, or best efficiency (%) for "all"
  games: number;
}

/**
 * Ranking across all users. Per mode: best raw score. "all": best efficiency
 * (% of each mode's max), so different modes stay comparable.
 */
export async function leaderboard(mode: string): Promise<LeaderboardEntry[]> {
  const rows =
    mode === "all"
      ? await db.execute(sql`
          select u.login as login,
                 (max(g.score::float / nullif(g.total, 0) / 1000) * 100) as value,
                 count(g.id)::int as games
          from ${games} g join users u on u.id = g.user_id
          group by u.id, u.login
          order by value desc
          limit 100`)
      : await db.execute(sql`
          select u.login as login,
                 max(g.score)::int as value,
                 count(g.id)::int as games
          from ${games} g join users u on u.id = g.user_id
          where g.mode = ${mode}
          group by u.id, u.login
          order by value desc
          limit 100`);
  return (rows.rows as { login: string; value: number; games: number }[]).map((r) => ({
    login: r.login,
    value: Number(r.value),
    games: r.games,
  }));
}

export interface Records {
  best: number; // this user's best score on the mode
  bestAll: number; // best score across all users on the mode
}

export async function records(mode: string, userId: string): Promise<Records> {
  const rows = await db.execute(sql`
    select
      coalesce(max(case when g.user_id = ${userId} then g.score end), 0)::int as best,
      coalesce(max(g.score), 0)::int as best_all
    from ${games} g
    where g.mode = ${mode}`);
  const r = (rows.rows as { best: number; best_all: number }[])[0];
  return { best: r?.best ?? 0, bestAll: r?.best_all ?? 0 };
}
