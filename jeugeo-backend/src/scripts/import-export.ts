import { readFileSync } from "node:fs";
import { hashPassword } from "../auth/password.ts";
import { db } from "../db/client.ts";
import { games, users } from "../db/schema.ts";
import type { RoundData } from "../domain.ts";

// One-off importer for a geoquizz-export.json dump. Players become users whose
// password equals their login; games are mapped onto the current schema
// (mode = continent, kind defaults to "find" for legacy dumps, wrong/rounds
// default to empty). Old player ids are remapped to the new user uuids.

interface ExportPlayer {
  id: string;
  name: string;
  createdAt: number;
}

interface ExportGame {
  id: string;
  playerId: string;
  date: number;
  continent: string;
  kind?: string;
  score: number;
  found: number;
  total: number;
  perfect: number;
  wrong?: number;
  avgTimeMs: number;
  avgDistKm?: number;
  durationMs: number;
  rounds?: RoundData[];
}

interface ExportFile {
  players: ExportPlayer[];
  games: ExportGame[];
}

const path = process.argv[2] ?? "geoquizz-export.json";
const data = JSON.parse(readFileSync(path, "utf8")) as ExportFile;

// Hash every password up front (in parallel), then insert users in one batch.
// Drizzle returns the inserted rows in values order, so we can remap old player
// ids to the new uuids by index.
const userValues = await Promise.all(
  data.players.map(async (p) => ({
    login: p.name,
    passwordHash: await hashPassword(p.name),
    createdAt: new Date(p.createdAt),
  })),
);
const insertedUsers = await db.insert(users).values(userValues).returning({ id: users.id });

const idMap = new Map<string, string>();
data.players.forEach((p, i) => {
  const row = insertedUsers[i];
  if (!row) throw new Error(`insert of user ${p.name} returned no row`);
  idMap.set(p.id, row.id);
  console.log(`user: ${p.name} (${p.id} -> ${row.id})`);
});

const gameRows = data.games.flatMap((g) => {
  const userId = idMap.get(g.playerId);
  if (!userId) {
    console.warn(`skip game ${g.id}: unknown player ${g.playerId}`);
    return [];
  }
  return [
    {
      userId,
      playedAt: new Date(g.date),
      mode: g.continent,
      kind: g.kind ?? "find",
      score: g.score,
      found: g.found,
      total: g.total,
      perfect: g.perfect,
      wrong: g.wrong ?? 0,
      avgTimeMs: g.avgTimeMs,
      avgDistKm: g.avgDistKm ?? null,
      durationMs: g.durationMs,
      rounds: g.rounds ?? [],
    },
  ];
});

if (gameRows.length > 0) await db.insert(games).values(gameRows);

console.log(`Imported ${data.players.length} users and ${gameRows.length} games.`);
process.exit(0);
