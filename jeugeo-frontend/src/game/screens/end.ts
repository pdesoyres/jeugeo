// End-of-game recap, rendered inside the question cartouche: score, per-mode
// stats, records, the mode leaderboard, and the celebration for a new best.
import { continentLabel } from "../continents.ts";
import { $, esc } from "../dom.ts";
import { launchConfetti, launchFireworks } from "../fx.ts";
import { pulseRecord, updateRecords } from "../hud.ts";
import { labelMissed } from "../labels.ts";
import { playFanfare } from "../audio.ts";
import { startGame } from "../play.ts";
import { navigate, paths } from "../router.ts";
import { continentLeaderboard, saveStore, store, uid } from "../store.ts";
import { ctx } from "../context.ts";

function saveGame(): void {
  const s = ctx.state!;
  const t = s.solveTimes;
  const avgTimeMs = t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : 0;
  const d = s.distances || [];
  const avgDistKm = d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : null;
  store.games.push({
    v: 2, // schema version (v2 carries raw per-round data)
    id: uid(),
    playerId: store.currentId,
    date: Date.now(),
    continent: s.continent,
    kind: s.kind || "find",
    avgDistKm, // place mode only; null otherwise
    score: s.score,
    // Aggregates kept for convenience; all of them are derivable from `rounds` below,
    // so new stat formulas (e.g. precision) can be recomputed on existing games.
    found: s.found,
    total: s.order.length,
    perfect: s.perfect,
    wrong: s.wrong,
    avgTimeMs,
    durationMs: Math.round(performance.now() - s.gameStartedAt),
    rounds: s.rounds, // raw: [{code,name,found,attempts,timeMs,points}]
  });
  saveStore();
}

export function showEndScreen(): void {
  const s = ctx.state!;
  saveGame();
  const avgS = s.solveTimes.length
    ? Math.round(s.solveTimes.reduce((a, b) => a + b, 0) / s.solveTimes.length / 1000)
    : "—";
  const continent = s.continent;
  // Records: compare against the bests captured before this game was saved.
  const beatAll = s.bestAllBefore > 0 && s.score > s.bestAllBefore;
  const beatSelf = s.bestBefore > 0 && s.score > s.bestBefore;
  const recordLine = beatAll
    ? `<div class="rc-record global">🏆 Nouveau record du monde !</div>`
    : beatSelf
      ? `<div class="rc-record perso">🥇 Nouveau record personnel !</div>`
      : "";

  const board = continentLeaderboard(continent);
  const medals = ["🥇", "🥈", "🥉"];
  const boardRows = board
    .map(
      (o, i) => `<li class="${o.id === store.currentId ? "me" : ""}">
      <span class="rk">${i < 3 ? medals[i] : i + 1}</span>
      <span class="nm">${esc(o.name)}</span><span class="sc">${o.best}</span></li>`,
    )
    .join("");

  // Recap inside the question card; keep the map visible and name the unfound countries on it.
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
  updateRecords(continent); // header now reflects the new best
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
