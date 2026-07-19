// The bridge from game logic to the UI. The header (<gq-hud>), the question card
// (<gq-prompt>), the end recap (<gq-recap>), the start gate (<gq-gate>) and the
// action bar (<gq-toolbar>) are Lit components that subscribe to the stores in
// core/stores.ts; game modules never touch them directly, they call the setters
// here, which write those stores. A few purely visual effects (the record pulse,
// the card-border flash) aren't state, so they stay as direct method calls on the
// component. Also owns the rAF loop behind the header's timer.
import type { GqHud } from "../components/gq-hud.ts";
import type { GqPrompt } from "../components/gq-prompt.ts";
import { ctx, type D3Selection } from "../core/context.ts";
import { $ } from "../lib/dom.ts";
import { accountList, currentIndex, currentLogin } from "../core/session.ts";
import {
  $cards,
  $gate,
  $hud,
  $prompt,
  $recap,
  $session,
  $toolbar,
  notifyGame,
  setGame,
} from "../core/stores.ts";
import type { ActiveNav, FeedbackKind, RecapData } from "../core/types.ts";

/** The header component (present in the static HTML, registered by app.ts). */
function hud(): GqHud {
  return $<GqHud>("gq-hud");
}

/** The live question card. */
function prompt(): GqPrompt {
  return $<GqPrompt>("gq-prompt");
}

/** Show the live prompt (and hide the recap). */
export function showPromptCard(): void {
  $cards.set("prompt");
}

/** Fill the end recap with a finished game's numbers, and show it in place of the prompt. */
export function setRecap(data: RecapData): void {
  $recap.set(data);
  $cards.set("recap");
}

/** Hide both cards (pre-game gate, or leaving to an overlay). */
export function hideCards(): void {
  $cards.set("none");
}

/** Set the instruction line ("Cliquez sur"…). */
export function setPromptLabel(label: string): void {
  $prompt.setKey("label", label);
}

/** Set the current target (a name, or a flag image URL for flags mode); resets the flash. */
export function setPromptTarget(name: string, flagUrl = ""): void {
  $prompt.setKey("targetName", name);
  $prompt.setKey("flagUrl", flagUrl);
  prompt().clearFlash();
}

/** Show the start gate with its "Commencer" button (countdown reset). */
export function showGate(): void {
  $gate.set({ open: true, count: "" });
}

/** Hide the start gate. */
export function hideGate(): void {
  $gate.setKey("open", false);
}

/** Set the countdown number shown in the gate ("3", "2", "1", "Partez !"). */
export function setGateCount(text: string): void {
  $gate.setKey("count", text);
}

/** Show or hide the in-game action bar (the "Quitter" button). */
export function setToolbar(open: boolean): void {
  $toolbar.set(open);
}

export function resetHeader(): void {
  setGame(null); // clears the live score & progress readouts
  $hud.set({ progressLabel: "Pays", timer: "0s", best: 0, bestAll: 0, activeNav: null });
  hud().clearPulses();
}

/** Highlight the primary-nav tab for the current page (or clear it). */
export function setActiveNav(target: ActiveNav | null): void {
  $hud.setKey("activeNav", target);
}

/** Reflect the device's accounts + the active one in the header (the switcher). */
export function renderPlayerChip(): void {
  // Sort the switcher by login, but keep each account's original session index so
  // switch/remove still target the right entry server-side.
  const accounts = accountList()
    .map((a, index) => ({ login: a.login, index }))
    .sort((x, y) => x.login.localeCompare(y.login, "fr", { sensitivity: "base" }));
  $session.set({ login: currentLogin(), accounts, current: currentIndex() });
}

/** Set the personal/world record readouts (fetched from the API by callers). */
export function setRecords(best: number, bestAll: number): void {
  $hud.setKey("best", best);
  $hud.setKey("bestAll", bestAll);
}

export function updateStats(): void {
  notifyGame(); // the header derives progress & score from the game store
}

export function setProgressLabel(label: string): void {
  $hud.setKey("progressLabel", label);
}

/** Restart the pulse on a record readout (best = personal, bestAll = world). */
export function pulseRecord(which: "best" | "bestAll"): void {
  hud().pulse(which);
}

export function renderLives(): void {
  notifyGame(); // the prompt derives lives / maxLives from the game store
}

export function setFeedback(text: string, kind: FeedbackKind): void {
  $prompt.setKey("feedback", text);
  $prompt.setKey("feedbackKind", kind);
}

// Flash the question card border: green on success, red on a miss.
export function flashPrompt(kind: string): void {
  prompt().flash(kind === "good" ? "good" : "bad");
}

// Toggle a class on a d3 selection for `ms`, then remove it.
export function flash(sel: D3Selection, cls: string, ms: number): void {
  sel.classed(cls, true);
  setTimeout(() => sel.classed(cls, false), ms);
}

export function startTimer(): void {
  const s = ctx.state;
  if (!s) return;
  if (s.timerRAF !== null) cancelAnimationFrame(s.timerRAF);
  const tick = (): void => {
    const secs = (performance.now() - s.startedAt) / 1000;
    $hud.setKey("timer", Math.floor(secs) + "s");
    s.timerRAF = requestAnimationFrame(tick);
  };
  tick();
}

export function stopTimer(): void {
  if (ctx.state && ctx.state.timerRAF !== null) cancelAnimationFrame(ctx.state.timerRAF);
}
