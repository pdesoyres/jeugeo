// Persistence layer (localStorage): players, finished games, options, and the
// derived records/leaderboards. No DOM — the HUD and screens read from here.
import { BASE_POINTS } from "./constants.ts";
import type { Game, Options, Player, Store } from "./types.ts";

const STORE_KEY = "geoquizz.v1";

export const store: Store = loadStore();

function loadStore(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Store | null;
    if (s && s.players) return s;
  } catch {
    // corrupt or absent — start fresh
  }
  return { players: [], currentId: null, games: [] };
}

export function saveStore(): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

const OPTION_DEFAULTS: Options = { attempts: 3, lockSolved: true };

export function options(): Options {
  store.options = Object.assign({}, OPTION_DEFAULTS, store.options);
  store.options.attempts = Math.max(1, Math.min(5, store.options.attempts | 0));
  return store.options;
}

export function ensurePlayer(): void {
  if (!store.players.length) {
    const p: Player = { id: uid(), name: "Anonyme", createdAt: Date.now() };
    store.players.push(p);
    store.currentId = p.id;
    saveStore();
  } else if (!store.players.some((p) => p.id === store.currentId)) {
    store.currentId = store.players[0]?.id ?? null;
    saveStore();
  }
}

export function currentPlayer(): Player {
  // Always defined after ensurePlayer(); the non-null assertion keeps call sites clean.
  return store.players.find((p) => p.id === store.currentId)!;
}

export function addPlayer(name: string): Player {
  const p: Player = { id: uid(), name: name.trim() || "Anonyme", createdAt: Date.now() };
  store.players.push(p);
  store.currentId = p.id;
  saveStore();
  return p;
}

export function selectPlayer(id: string): void {
  store.currentId = id;
  saveStore();
}

export function deleteCurrentPlayer(): void {
  store.games = store.games.filter((gm) => gm.playerId !== store.currentId);
  store.players = store.players.filter((p) => p.id !== store.currentId);
  store.currentId = store.players[0] ? store.players[0].id : null;
  ensurePlayer();
  saveStore();
}

export function playerGames(playerId: string | null, continentFilter?: string): Game[] {
  return store.games
    .filter((gm) => gm.playerId === playerId)
    .filter(
      (gm) => !continentFilter || continentFilter === "all" || gm.continent === continentFilter,
    )
    .sort((a, b) => a.date - b.date);
}

// Best score on a continent/mode, for one player and for everyone.
export function bestScore(continent: string, playerId: string | null): number {
  return store.games
    .filter((gm) => gm.continent === continent && gm.playerId === playerId)
    .reduce((m, gm) => Math.max(m, gm.score), 0);
}

export function bestScoreAll(continent: string): number {
  return store.games
    .filter((gm) => gm.continent === continent)
    .reduce((m, gm) => Math.max(m, gm.score), 0);
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  best: number;
}

// All players who have played a continent, ranked by their best score (desc).
export function continentLeaderboard(continent: string): LeaderboardEntry[] {
  return store.players
    .map((p) => ({ id: p.id, name: p.name, best: bestScore(continent, p.id) }))
    .filter((o) => o.best > 0)
    .sort((a, b) => b.best - a.best);
}

export interface RankEntry {
  id: string;
  name: string;
  value: number;
  games: number;
}

// Ranking of every player. Per mode: best raw score. "all": best efficiency
// (% of the mode's max), so different modes stay comparable.
export function leaderboardData(filter: string): RankEntry[] {
  const pctOf = (gm: Game): number => (gm.total ? (100 * gm.score) / (gm.total * BASE_POINTS) : 0);
  return store.players
    .map((p) => {
      const games = store.games.filter(
        (gm) => gm.playerId === p.id && (filter === "all" || gm.continent === filter),
      );
      const value =
        filter === "all"
          ? games.reduce((m, gm) => Math.max(m, pctOf(gm)), 0)
          : games.reduce((m, gm) => Math.max(m, gm.score), 0);
      return { id: p.id, name: p.name, value, games: games.length };
    })
    .filter((o) => o.games > 0)
    .sort((a, b) => b.value - a.value);
}
