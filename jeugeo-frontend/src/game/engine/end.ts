// End-of-game recap, rendered inside the question cartouche: score, per-mode
// stats, records, the mode leaderboard, and the celebration for a new best.
// The game is saved to the API, then the mode leaderboard + records are fetched.
import { apiLeaderboard, apiRecords, apiSaveGame } from "../../core/api.ts";
import { toast } from "../../design-system/components/gq-toast.ts";
import { playFanfare } from "../lib/audio.ts";
import type { RecapRecord } from "../core/types.ts";
import { continentLabel } from "../data/modes.ts";
import { ctx } from "../core/context.ts";
import { launchConfetti, launchFireworks } from "../lib/fx.ts";
import { pulseRecord, setRecap, setRecords } from "./events.ts";
import { labelMissed } from "./labels.ts";
import { currentProfileName } from "../../core/session.ts";
import type { GameState } from "../core/types.ts";
import type { Game } from "../../core/types.ts";

/** Build the game payload (server sets id/date). */
function toPayload(s: GameState): Omit<Game, "id" | "date"> {
  const t = s.solveTimes;
  const avgTimeMs = t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : 0;
  const d = s.distances || [];
  const avgDistKm = d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : null;
  return {
    continent: s.continent,
    kind: s.kind || "find",
    score: s.score,
    found: s.found,
    total: s.order.length,
    perfect: s.perfect,
    wrong: s.wrong,
    avgTimeMs,
    avgDistKm, // place mode only; null otherwise
    durationMs: Math.round(performance.now() - s.gameStartedAt),
    rounds: s.rounds, // raw per-round data, so any stat can be recomputed later
  };
}

export async function showEndScreen(): Promise<void> {
  const s = ctx.state!;
  const my = ctx.runToken;
  const continent = s.continent;

  // Persist the game, then fetch the fresh leaderboard + records for this mode.
  // The recap shows either way — the game was played — but a score that never
  // reached the server has to say so, and there is no form here to say it in.
  await apiSaveGame(toPayload(s)).catch((err: unknown) => {
    console.error("Échec de l'enregistrement de la partie", err);
    toast("Votre partie n'a pas pu être enregistrée. Vérifiez votre connexion.", "error");
  });
  const [board, rec] = await Promise.all([
    apiLeaderboard(continent).catch(() => []),
    apiRecords(continent).catch(() => ({ best: 0, bestAll: 0 })),
  ]);
  if (my !== ctx.runToken) return; // player left while saving

  const avgS = s.solveTimes.length
    ? Math.round(s.solveTimes.reduce((a, b) => a + b, 0) / s.solveTimes.length / 1000)
    : "—";
  // Records: compare the score against the bests captured before this game.
  const beatAll = s.bestAllBefore > 0 && s.score > s.bestAllBefore;
  const beatSelf = s.bestBefore > 0 && s.score > s.bestBefore;
  const record: RecapRecord = beatAll ? "global" : beatSelf ? "perso" : null;

  const total = s.order.length;
  let lines: string[];
  let sub: string;
  if (s.kind === "place") {
    const dArr = s.distances ?? [];
    const avgD = dArr.length ? Math.round(dArr.reduce((a, b) => a + b, 0) / dArr.length) : 0;
    const bestD = dArr.length ? Math.round(Math.min(...dArr)) : 0;
    lines = [
      `${s.found}/${total} villes à moins de 50 km · ${s.perfect} dans le mille 🎯`,
      `Distance moy. ${avgD} km · meilleure ${bestD} km · ${avgS}s moy.`,
    ];
    sub =
      s.perfect === total
        ? "Sans-faute parfait ! 🎉"
        : s.found === total
          ? "Toutes les villes bien placées ! 👏"
          : "Plus c'est rapide et précis, plus ça rapporte.";
  } else {
    const precision = s.found + s.wrong ? Math.round((100 * s.found) / (s.found + s.wrong)) : 0;
    lines = [
      `${s.found}/${total} trouvés · ${s.perfect} sans faute · ${avgS}s moy.`,
      `${precision}% de précision · ${s.wrong} clic${s.wrong > 1 ? "s" : ""} raté${s.wrong > 1 ? "s" : ""}`,
    ];
    sub = s.missed.length
      ? `${s.missed.length} non trouvé${s.missed.length > 1 ? "s" : ""} — nommé${s.missed.length > 1 ? "s" : ""} sur la carte`
      : "Sans-faute parfait ! 🎉";
  }

  // The recap card replaces the live prompt; keep the map visible and name the
  // unfound zones on it.
  setRecap({
    heading: continentLabel(continent),
    score: s.score,
    lines,
    sub,
    record,
    board,
    me: currentProfileName() ?? "",
    continent,
  });
  labelMissed();
  setRecords(rec.best, rec.bestAll); // header now reflects the new best
  if (beatAll) pulseRecord("bestAll");
  else if (beatSelf) pulseRecord("best");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (beatAll) {
    if (!reduceMotion) launchFireworks();
    playFanfare(true);
  } else if (beatSelf) {
    if (!reduceMotion) launchConfetti();
    playFanfare(false);
  }
}
