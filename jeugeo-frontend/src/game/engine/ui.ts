// The bridge from game logic to the UI components. The header (<gq-hud>), the
// question card (<gq-prompt>), the end recap (<gq-recap>), the start gate
// (<gq-gate>) and the action bar (<gq-toolbar>) are Lit components; game modules
// never touch them directly, they call the setters here, which just assign
// reactive properties. Also owns the rAF loop behind the header's timer.
import type { GqGate } from "../components/gq-gate.ts";
import type { ActiveNav, GqHud } from "../components/gq-hud.ts";
import type { FeedbackKind, GqPrompt } from "../components/gq-prompt.ts";
import type { GqRecap, RecapData } from "../components/gq-recap.ts";
import type { GqToolbar } from "../components/gq-toolbar.ts";
import { ctx, type D3Selection } from "../core/context.ts";
import { $ } from "../lib/dom.ts";
import { accountList, currentIndex, currentLogin } from "../core/session.ts";

/** The header component (present in the static HTML, registered by app.ts). */
function hud(): GqHud {
  return $<GqHud>("gq-hud");
}

/** The live question card. */
function prompt(): GqPrompt {
  return $<GqPrompt>("gq-prompt");
}

/** The end-of-game recap card. */
function recapCard(): GqRecap {
  return $<GqRecap>("gq-recap");
}

/** Show the live prompt (and hide the recap). */
export function showPromptCard(): void {
  prompt().hidden = false;
  recapCard().hidden = true;
}

/** Fill the end recap with a finished game's numbers, and show it in place of the prompt. */
export function setRecap(data: RecapData): void {
  Object.assign(recapCard(), data);
  prompt().hidden = true;
  recapCard().hidden = false;
}

/** Hide both cards (pre-game gate, or leaving to an overlay). */
export function hideCards(): void {
  prompt().hidden = true;
  recapCard().hidden = true;
}

/** Set the instruction line ("Cliquez sur"…). */
export function setPromptLabel(label: string): void {
  prompt().label = label;
}

/** Set the current target (a name, or a flag image URL for flags mode); resets the flash. */
export function setPromptTarget(name: string, flagUrl = ""): void {
  const p = prompt();
  p.targetName = name;
  p.flagUrl = flagUrl;
  p.clearFlash();
}

/** The start gate overlay (button + countdown). */
function gate(): GqGate {
  return $<GqGate>("gq-gate");
}

/** Show the start gate with its "Commencer" button (countdown reset). */
export function showGate(): void {
  const g = gate();
  g.count = "";
  g.hidden = false;
}

/** Hide the start gate. */
export function hideGate(): void {
  gate().hidden = true;
}

/** Set the countdown number shown in the gate ("3", "2", "1", "Partez !"). */
export function setGateCount(text: string): void {
  gate().count = text;
}

/** Show or hide the in-game action bar (the "Quitter" button). */
export function setToolbar(open: boolean): void {
  $<GqToolbar>("gq-toolbar").open = open;
}

export function resetHeader(): void {
  const h = hud();
  h.progress = "0/0";
  h.score = "0";
  h.timer = "0s";
  h.best = "—";
  h.bestAll = "—";
  h.clearPulses();
}

/** Highlight the primary-nav tab for the current page (or clear it). */
export function setActiveNav(target: ActiveNav | null): void {
  hud().activeNav = target;
}

/** Reflect the device's accounts + the active one in the header (the switcher). */
export function renderPlayerChip(): void {
  const h = hud();
  h.login = currentLogin();
  // Sort the switcher by login, but keep each account's original session index so
  // switch/remove still target the right entry server-side.
  h.accounts = accountList()
    .map((a, index) => ({ login: a.login, index }))
    .sort((x, y) => x.login.localeCompare(y.login, "fr", { sensitivity: "base" }));
  h.current = currentIndex();
}

/** Set the personal/world record readouts (fetched from the API by callers). */
export function setRecords(best: number, bestAll: number): void {
  const h = hud();
  h.best = String(best || "—");
  h.bestAll = String(bestAll || "—");
}

export function updateStats(): void {
  const s = ctx.state;
  if (!s) return;
  const h = hud();
  h.progress = `${Math.min(s.idx + 1, s.order.length)}/${s.order.length}`;
  h.score = String(s.score);
}

export function setProgressLabel(label: string): void {
  hud().progressLabel = label;
}

/** Restart the pulse on a record readout (best = personal, bestAll = world). */
export function pulseRecord(which: "best" | "bestAll"): void {
  hud().pulse(which);
}

export function renderLives(): void {
  const s = ctx.state;
  if (!s) return;
  const p = prompt();
  p.lives = s.lives;
  p.maxLives = s.maxLives; // 0 in place mode → the card hides the lives row
}

export function setFeedback(text: string, kind: FeedbackKind): void {
  const p = prompt();
  p.feedback = text;
  p.feedbackKind = kind;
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
  const h = hud();
  const tick = (): void => {
    const secs = (performance.now() - s.startedAt) / 1000;
    h.timer = Math.floor(secs) + "s";
    s.timerRAF = requestAnimationFrame(tick);
  };
  tick();
}

export function stopTimer(): void {
  if (ctx.state && ctx.state.timerRAF !== null) cancelAnimationFrame(ctx.state.timerRAF);
}
