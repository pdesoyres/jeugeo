import { readFileSync } from "node:fs";
import { hashPassword } from "../auth/password.ts";
import { db } from "../db/client.ts";
import { accounts, authMethods, games, profiles } from "../db/schema.ts";
import type { RoundData } from "../domain.ts";

// One-off importer for a geoquizz-export.json dump. Each player becomes an
// e-mail-less account (pseudo as the legacy login, password = the pseudo) plus a
// single profile of the same name — exactly the shape the e-mail migration
// expects, so the imported accounts go through the same "claim your e-mail"
// screen. Games are mapped onto the current schema (mode = continent, kind
// defaults to "find" for legacy dumps, wrong/rounds default to empty) and
// attached to the profile.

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

// Hash every password up front (in parallel), then insert accounts in one batch.
// Drizzle returns the inserted rows in values order, so the sign-in methods, the
// profiles and then the games can be matched back to their player by index.
const hashes = await Promise.all(data.players.map((p) => hashPassword(p.name)));
const accountValues = data.players.map((p) => ({
  legacyLogin: p.name,
  createdAt: new Date(p.createdAt),
}));
const insertedAccounts = await db
  .insert(accounts)
  .values(accountValues)
  .returning({ id: accounts.id });

// The password is a sign-in method like any other, so it is a row of its own
// (subject = the account id, exactly what createAccountWithProfile does).
await db.insert(authMethods).values(
  data.players.map((p, i) => {
    const row = insertedAccounts[i];
    if (!row) throw new Error(`insert of account ${p.name} returned no row`);
    return {
      accountId: row.id,
      provider: "password",
      subject: row.id,
      secret: hashes[i]!,
      createdAt: new Date(p.createdAt),
    };
  }),
);

const profileValues = data.players.map((p, i) => {
  const row = insertedAccounts[i];
  if (!row) throw new Error(`insert of account ${p.name} returned no row`);
  return { accountId: row.id, name: p.name, createdAt: new Date(p.createdAt) };
});
const insertedProfiles = await db
  .insert(profiles)
  .values(profileValues)
  .returning({ id: profiles.id });

const idMap = new Map<string, string>();
data.players.forEach((p, i) => {
  const row = insertedProfiles[i];
  if (!row) throw new Error(`insert of profile ${p.name} returned no row`);
  idMap.set(p.id, row.id);
  console.log(`player: ${p.name} (${p.id} -> profile ${row.id})`);
});

const gameRows = data.games.flatMap((g) => {
  const profileId = idMap.get(g.playerId);
  if (!profileId) {
    console.warn(`skip game ${g.id}: unknown player ${g.playerId}`);
    return [];
  }
  return [
    {
      profileId,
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

console.log(`Imported ${data.players.length} accounts/profiles and ${gameRows.length} games.`);
process.exit(0);
