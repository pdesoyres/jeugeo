// End-of-game recap, rendered inside the question cartouche: score, per-mode
// stats, records, the mode leaderboard, and the celebration for a new best.
// The game is saved to the API, then the mode leaderboard + records are fetched.
import { apiLeaderboard, apiRecords, apiSaveGame } from "../api.ts";
import { playFanfare } from "../audio.ts";
import { continentLabel } from "../continents.ts";
import { ctx } from "../context.ts";
import { $, esc } from "../dom.ts";
import { launchConfetti, launchFireworks } from "../fx.ts";
import { pulseRecord, setRecords } from "../hud.ts";
import { labelMissed } from "../labels.ts";
import { startGame } from "../play.ts";
import { navigate, paths } from "../router.ts";
import { currentLogin } from "../session.ts";
import type { Game, GameState } from "../types.ts";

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
  await apiSaveGame(toPayload(s)).catch((err: unknown) =>
    console.error("Échec de l'enregistrement de la partie", err),
  );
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
  const recordLine = beatAll
    ? `<div class="rc-record global">🏆 Nouveau record du monde !</div>`
    : beatSelf
      ? `<div class="rc-record perso">🥇 Nouveau record personnel !</div>`
      : "";

  const me = currentLogin();
  const medals = ["🥇", "🥈", "🥉"];
  const boardRows = board
    .map(
      (o, i) => `<li class="${o.login === me ? "me" : ""}">
      <span class="rk">${i < 3 ? medals[i] : i + 1}</span>
      <span class="nm">${esc(o.login)}</span><span class="sc">${o.value}</span></li>`,
    )
    .join("");

  // Recap inside the question card; keep the map visible and name the unfound zones on it.
  $("#prompt").classList.remove("flash-good", "flash-bad");
  $("#prompt-play").style.display = "none";
  const recap = $("#prompt-recap");
  recap.style.display = "block";
  const total = s.order.length;
  let statLines: string;
  if (s.kind === "place") {
    const dArr = s.distances ?? [];
    const avgD = dArr.length ? Math.round(dArr.reduce((a, b) => a + b, 0) / dArr.length) : 0;
    const bestD = dArr.length ? Math.round(Math.min(...dArr)) : 0;
    statLines = `
    <div class="rc-line">${s.found}/${total} villes à moins de 50 km · ${s.perfect} dans le mille 🎯</div>
    <div class="rc-line">Distance moy. ${avgD} km · meilleure ${bestD} km · ${avgS}s moy.</div>
    <div class="rc-sub">${
      s.perfect === total
        ? "Sans-faute parfait ! 🎉"
        : s.found === total
          ? "Toutes les villes bien placées ! 👏"
          : "Plus c'est rapide et précis, plus ça rapporte."
    }</div>`;
  } else {
    statLines = `
    <div class="rc-line">${s.found}/${total} trouvés · ${s.perfect} sans faute · ${avgS}s moy.</div>
    <div class="rc-line">${s.found + s.wrong ? Math.round((100 * s.found) / (s.found + s.wrong)) : 0}% de précision · ${s.wrong} clic${s.wrong > 1 ? "s" : ""} raté${s.wrong > 1 ? "s" : ""}</div>
    <div class="rc-sub">${
      s.missed.length
        ? `${s.missed.length} non trouvé${s.missed.length > 1 ? "s" : ""} — nommé${s.missed.length > 1 ? "s" : ""} sur la carte`
        : "Sans-faute parfait ! 🎉"
    }</div>`;
  }
  recap.innerHTML = `
    <div class="rc-title">Partie terminée — ${continentLabel(continent)}</div>
    <div class="rc-score">${s.score} pts</div>
    ${statLines}
    ${recordLine}
    <div class="rc-board">
      <div class="rc-board-title">Classement — ${continentLabel(continent)}</div>
      <ol>${boardRows}</ol>
    </div>
    <div class="rc-actions">
      <button class="go" id="rc-replay">↻ Rejouer</button>
      <button id="rc-menu">≡ Continent</button>
      <button id="rc-stats">📊 Stats</button>
    </div>`;
  $("#prompt").style.display = "block";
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

  $<HTMLButtonElement>("#rc-replay").onclick = () => startGame(continent);
  $<HTMLButtonElement>("#rc-menu").onclick = () => navigate(paths.menu);
  $<HTMLButtonElement>("#rc-stats").onclick = () => navigate(paths.stats(continent));
}
