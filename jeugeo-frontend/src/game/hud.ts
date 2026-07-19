// Header + prompt UI helpers. The header is a <gq-hud> Lit component driven
// through its reactive properties; the prompt (lives, feedback, timer, flashes)
// is still imperative light DOM tied to the turn loop.
import type { ActiveNav, GqHud } from "./components/gq-hud.ts";
import type { GqToolbar } from "./components/gq-toolbar.ts";
import { ctx, type D3Selection } from "./context.ts";
import { $ } from "./dom.ts";
import { accountList, currentIndex, currentLogin } from "./session.ts";

/** The header component (present in the static HTML, registered by app.ts). */
function hud(): GqHud {
  return $<GqHud>("gq-hud");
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
  let html = "";
  for (let i = 0; i < s.maxLives; i++)
    html += `<div class="life ${i < s.lives ? "" : "lost"}"></div>`;
  $("#lives").innerHTML = html;
}

export function setFeedback(text: string, kind: string): void {
  const el = $("#feedback");
  el.textContent = text;
  el.className = "feedback " + (kind || "");
}

// Flash the question card border: green on success, red on a miss.
export function flashPrompt(kind: string): void {
  const el = $("#prompt");
  el.classList.remove("flash-good", "flash-bad");
  void el.offsetWidth; // reflow so the animation restarts
  el.classList.add(kind === "good" ? "flash-good" : "flash-bad");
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
