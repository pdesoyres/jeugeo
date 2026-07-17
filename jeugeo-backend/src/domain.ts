// Domain types shared across the backend (DB schema, repositories, routes).

/** Raw outcome of one round, stored in games.rounds (jsonb). */
export interface RoundData {
  code: string | null;
  name: string;
  found: boolean;
  attempts?: number; // click-the-shape modes
  distKm?: number; // place modes
  timeMs: number;
  points: number;
}

/** A finished game as returned to / accepted from the client. */
export interface GameDto {
  id: string;
  date: number; // epoch ms (playedAt)
  continent: string; // the mode key
  kind: string;
  score: number;
  found: number;
  total: number;
  perfect: number;
  wrong: number;
  avgTimeMs: number;
  avgDistKm: number | null;
  durationMs: number;
  rounds: RoundData[];
}
