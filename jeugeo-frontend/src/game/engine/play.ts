// The click-the-shape turn loop: start a game, run the start gate + countdown,
// then serve zones one at a time and score each click. Place modes branch out to
// place.ts; both share the HUD, the end screen and the persisted records.
import { apiRecords } from "../../core/api.ts";
import { playBeep } from "../lib/audio.ts";
import { capitalFor } from "../data/capitals.ts";
import { ctx, svg } from "../core/context.ts";
import { flagUrlFor } from "../data/flags.ts";
import { computePoints, shuffle } from "../lib/geo.ts";
import {
  flashPrompt,
  hideCards,
  hideGate,
  renderLives,
  setFeedback,
  setGateCount,
  setProgressLabel,
  setPromptLabel,
  setPromptTarget,
  setRecords,
  setToolbar,
  showGate,
  showPromptCard,
  startTimer,
  stopTimer,
  updateStats,
} from "./events.ts";
import { clearFlashLabel, flashCountryLabel } from "./labels.ts";
import { drawMap, flash, marks, placeCapital } from "./map.ts";
import { getModeFeatures, MODES, modeCache, nameFnFor } from "../data/modes.ts";
import { nextPlace, setupPlaceGame } from "./place.ts";
import { showEndScreen } from "./end.ts";
import { getOptions } from "../../core/session.ts";
import {
  countdown,
  progressLabels,
  promptLabels,
  revealed,
  scored,
  triesLeft,
} from "../core/copy.ts";
import type { Zone } from "../core/types.ts";

/**
 * Put the game surface away: the play page leaving the screen. Bumping the run
 * token is what actually stops the game — every deferred step (the countdown,
 * the pause between two questions, an in-flight fetch) checks it before touching
 * anything, so none of them can fire into a screen that has moved on.
 */
export function leaveGame(): void {
  ctx.runToken++;
  stopTimer();
  ctx.state = null;
  svg.style("display", "none");
}

export function startGame(modeKey: string): void {
  ctx.runToken++;
  const my = ctx.runToken;
  // "Place the city" modes use a France backdrop (the regions geojson) and a
  // completely different turn loop — branch out before the click-the-shape setup.
  if (MODES[modeKey] && MODES[modeKey].kind === "place") {
    getModeFeatures("frontieres/france-regions", (basemap) => {
      if (my !== ctx.runToken || !basemap) return;
      void setupPlaceGame(modeKey, basemap);
    });
    return;
  }
  getModeFeatures(modeKey, async (feats) => {
    if (my !== ctx.runToken || !feats || !feats.length) return; // player left during a (France) load
    const ov = MODES[modeKey]?.overlay;
    if (ov && !modeCache[ov]) {
      getModeFeatures(ov, () => {
        if (my === ctx.runToken) startGame(modeKey);
      });
      return;
    }
    drawMap(feats, modeKey);

    const o = getOptions();
    // Records captured before this game, to detect a new best at the end.
    const rec = await apiRecords(modeKey).catch(() => ({ best: 0, bestAll: 0 }));
    if (my !== ctx.runToken) return; // player left during the fetch
    const mk = MODES[modeKey]?.kind; // "capital" | "flag" (place branched out earlier)
    const order = shuffle(feats.map((_f, i) => i)); // indices into feats
    ctx.state = {
      continent: modeKey,
      kind: mk === "capital" || mk === "flag" ? mk : undefined,
      placedCaps: mk === "capital" ? [] : undefined,
      feats,
      order,
      nameFn: nameFnFor(modeKey),
      idx: -1,
      score: 0,
      found: 0,
      perfect: 0,
      attempts: 0,
      maxLives: o.attempts,
      lives: o.attempts,
      lockSolved: o.lockSolved,
      startedAt: 0,
      locked: false,
      timerRAF: null,
      solveTimes: [],
      missed: [],
      wrong: 0,
      rounds: [],
      gameStartedAt: performance.now(),
      bestBefore: rec.best,
      bestAllBefore: rec.bestAll,
    };

    hideCards();
    setToolbar(true);
    updateStats();
    setRecords(rec.best, rec.bestAll);
    // Wait for the player: show "Commencer", then a 3…2…1 countdown before the clock starts.
    showGate();
  });
}

export function runCountdown(): void {
  const my = ctx.runToken; // cancels if the player leaves/restarts
  const seq = countdown;
  let i = 0;
  const tick = (): void => {
    if (my !== ctx.runToken) return;
    setGateCount(seq[i]!); // each value pops fresh (gq-gate restarts the animation)
    playBeep(i === seq.length - 1);
    if (i < seq.length - 1) {
      i++;
      setTimeout(tick, 800);
    } else
      setTimeout(() => {
        if (my !== ctx.runToken) return;
        hideGate();
        beginPlay();
      }, 550);
  };
  tick();
}

function beginPlay(): void {
  const s = ctx.state!;
  showPromptCard();
  s.gameStartedAt = performance.now(); // measure duration from the actual start
  if (s.kind === "place") {
    setPromptLabel(promptLabels.place);
    setProgressLabel(progressLabels.place);
    nextPlace();
  } else if (s.kind === "capital") {
    setPromptLabel(promptLabels.capital);
    setProgressLabel(progressLabels.capital);
    nextCountry(); // sets first capital and starts the clock
  } else if (s.kind === "flag") {
    setPromptLabel(promptLabels.flag);
    setProgressLabel(progressLabels.flag);
    nextCountry(); // sets first flag and starts the clock
  } else if (MODES[s.continent]?.kind === "sea") {
    setPromptLabel(promptLabels.find);
    setProgressLabel(progressLabels.sea);
    nextCountry(); // sets first sea and starts the clock
  } else if (MODES[s.continent]?.kind === "river") {
    setPromptLabel(promptLabels.find);
    setProgressLabel(progressLabels.river);
    nextCountry(); // sets first river and starts the clock
  } else {
    setPromptLabel(promptLabels.find);
    setProgressLabel(progressLabels.country);
    nextCountry(); // sets first country and starts the clock
  }
}

export function nextCountry(): void {
  const s = ctx.state!;
  s.idx++;
  if (s.idx >= s.order.length) {
    stopTimer();
    void showEndScreen();
    return;
  }
  s.attempts = 0;
  s.lives = s.maxLives;
  s.locked = false;
  const featIndex = s.order[s.idx]!;
  const f = s.feats[featIndex]!;
  // Flags mode shows a flag image (no name); capitals asks for the capital;
  // every other mode names the zone itself. setPromptTarget also clears the flash.
  if (s.kind === "flag") setPromptTarget("", flagUrlFor(f) ?? "");
  else setPromptTarget(s.kind === "capital" ? (capitalFor(f)?.name ?? "") : s.nameFn(f));
  clearFlashLabel();
  setFeedback("", "");
  renderLives();
  updateStats();
  s.startedAt = performance.now();
  startTimer();
}

// Stable-ish identifier for a feature (ISO code for countries, INSEE code for FR zones).
function featCode(f: Zone): string | null {
  return f.properties.code || f.properties.ISO_A3 || f.properties.NAME || null;
}

// Append the raw outcome of one zone so any stat can be recomputed later from raw data.
function recordRound(i: number, found: boolean, timeMs: number, points: number): void {
  const s = ctx.state!;
  const f = s.feats[i]!;
  s.rounds.push({
    code: featCode(f),
    name: s.nameFn(f),
    found,
    attempts: s.attempts,
    timeMs,
    points,
  });
}

// Capitals mode: reveal the asked capital at its true coordinates and remember it
// so a resize can re-draw the ones already placed.
function dropCapital(i: number): void {
  const s = ctx.state!;
  if (s.kind !== "capital") return;
  s.placedCaps!.push(i);
  placeCapital(i);
}

export function handleClick(clickedFeatIndex: number): void {
  const s = ctx.state;
  if (!s || s.locked) return;
  const targetFeatIndex = s.order[s.idx]!;

  if (clickedFeatIndex === targetFeatIndex) {
    // correct
    s.locked = true;
    stopTimer();
    const elapsed = performance.now() - s.startedAt;
    const pts = computePoints(s.attempts, elapsed);
    s.solveTimes.push(elapsed);
    s.score += pts;
    s.found++;
    if (s.attempts === 0) s.perfect++;
    recordRound(targetFeatIndex, true, Math.round(elapsed), pts);
    marks(clickedFeatIndex).classed("correct", true).classed("locked", true);
    dropCapital(targetFeatIndex);
    setFeedback(scored(pts), "good");
    flashPrompt("good");
    updateStats();
    setTimeout(() => {
      if (s.lockSolved)
        marks(clickedFeatIndex).classed("correct", false).classed("solved locked", true);
      else marks(clickedFeatIndex).classed("correct locked", false);
      nextCountry();
    }, 850);
  } else {
    // wrong
    s.attempts++;
    s.lives--;
    s.wrong++;
    flash(marks(clickedFeatIndex), "wrong", 400);
    renderLives();
    flashCountryLabel(clickedFeatIndex, "wrong-lbl"); // name the clicked country on the map
    if (s.lives <= 0) {
      // out of tries: reveal the right country, then move on
      s.locked = true;
      stopTimer();
      s.missed.push(targetFeatIndex);
      recordRound(targetFeatIndex, false, Math.round(performance.now() - s.startedAt), 0);
      const name = s.nameFn(s.feats[targetFeatIndex]!);
      setFeedback(revealed(name), "bad");
      flashPrompt("bad");
      flashCountryLabel(targetFeatIndex, "good-lbl"); // name the correct country where it flashes
      dropCapital(targetFeatIndex);
      marks(targetFeatIndex).classed("reveal", true);
      setTimeout(() => {
        if (s.lockSolved)
          marks(targetFeatIndex).classed("reveal", false).classed("missed locked", true);
        else marks(targetFeatIndex).classed("reveal", false);
        nextCountry();
      }, 1300);
    } else {
      setFeedback(triesLeft(s.lives), "warn");
    }
  }
}
