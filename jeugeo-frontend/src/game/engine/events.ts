// The engine's outbound channel — the one way game logic reaches the screen.
// The turn loops call the setters below; each one *announces* what changed and
// nothing more: no component, no DOM, no shared mutable view state. <gq-play>,
// the page that owns the game surface, is what listens: it holds the announced
// values and hands them to <gq-prompt> / <gq-recap> / <gq-gate> / <gq-toolbar>
// as properties. What the header shows travels one hop further — <gq-play>
// passes it up to the shell, which owns <gq-hud>.
//
// Also owns the rAF loop behind the header's timer, which is the one piece of
// screen state the engine has to keep ticking on its own.
import { ctx } from "../core/context.ts";
import type { Cards, FeedbackKind, PromptView, RecapData } from "../core/types.ts";
import type { HudStats } from "../../core/types.ts";

/** Everything the engine can announce. */
export type EngineEvent =
  /** Which cartouche card to show (the live prompt, the recap, or neither). */
  | { type: "cards"; cards: Cards }
  /** New values for some of the question card's fields. */
  | { type: "prompt"; patch: Partial<PromptView> }
  /** The finished game's numbers, for the recap card. */
  | { type: "recap"; recap: RecapData }
  /** The start gate: shown or not, and the countdown value it displays. */
  | { type: "gate"; open: boolean; count?: string }
  /** The in-game action bar ("Quitter"). */
  | { type: "toolbar"; open: boolean }
  /** New values for some of the header's readouts. */
  | { type: "stats"; patch: Partial<HudStats> }
  /** One-shot: pulse the question card's border, or clear a pulse in progress. */
  | { type: "flash"; tone: "good" | "bad" | null }
  /** One-shot: pulse a record readout in the header (a new best was just set). */
  | { type: "record"; which: "best" | "bestAll" };

type Listener = (event: EngineEvent) => void;

const listeners = new Set<Listener>();

/** Listen to the engine. Returns the unsubscribe function. */
export function onEngine(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function emit(event: EngineEvent): void {
  for (const listener of listeners) listener(event);
}

// ---------- the cartouche cards ----------

/** Show the live prompt (and hide the recap). */
export function showPromptCard(): void {
  emit({ type: "cards", cards: "prompt" });
}

/** Fill the end recap with a finished game's numbers, and show it in place of the prompt. */
export function setRecap(recap: RecapData): void {
  emit({ type: "recap", recap });
  emit({ type: "cards", cards: "recap" });
}

/** Hide both cards (pre-game gate, or leaving to an overlay). */
export function hideCards(): void {
  emit({ type: "cards", cards: "none" });
}

// ---------- the question card ----------

/** Set the instruction line ("Cliquez sur"…). */
export function setPromptLabel(label: string): void {
  emit({ type: "prompt", patch: { label } });
}

/** Set the current target (a name, or a flag image URL for flags mode); resets the flash. */
export function setPromptTarget(target: string, flagUrl = ""): void {
  emit({ type: "prompt", patch: { target, flagUrl } });
  emit({ type: "flash", tone: null });
}

export function setFeedback(feedback: string, feedbackKind: FeedbackKind): void {
  emit({ type: "prompt", patch: { feedback, feedbackKind } });
}

/** Publish the lives left on the current question (place modes have none). */
export function renderLives(): void {
  const s = ctx.state;
  if (!s) return;
  emit({ type: "prompt", patch: { lives: s.lives, maxLives: s.maxLives } });
}

/** Flash the question card border: green on success, red on a miss. */
export function flashPrompt(kind: string): void {
  emit({ type: "flash", tone: kind === "good" ? "good" : "bad" });
}

// ---------- the start gate & the action bar ----------

/** Show the start gate with its "Commencer" button (countdown reset). */
export function showGate(): void {
  emit({ type: "gate", open: true, count: "" });
}

export function hideGate(): void {
  emit({ type: "gate", open: false });
}

/** Set the countdown number shown in the gate ("3", "2", "1", "Partez !"). */
export function setGateCount(count: string): void {
  emit({ type: "gate", open: true, count });
}

/** Show or hide the in-game action bar (the "Quitter" button). */
export function setToolbar(open: boolean): void {
  emit({ type: "toolbar", open });
}

// ---------- the header readouts ----------

/** Publish the live score & progress, read off the game the turn loop mutates. */
export function updateStats(): void {
  const s = ctx.state;
  if (!s) return;
  emit({
    type: "stats",
    patch: {
      progress: `${Math.min(s.idx + 1, s.order.length)}/${s.order.length}`,
      score: String(s.score),
    },
  });
}

export function setProgressLabel(progressLabel: string): void {
  emit({ type: "stats", patch: { progressLabel } });
}

/** Set the personal/world record readouts (fetched from the API by callers). */
export function setRecords(best: number, bestAll: number): void {
  emit({ type: "stats", patch: { best, bestAll } });
}

/** Restart the pulse on a record readout (best = personal, bestAll = world). */
export function pulseRecord(which: "best" | "bestAll"): void {
  emit({ type: "record", which });
}

// ---------- the clock ----------

export function startTimer(): void {
  const s = ctx.state;
  if (!s) return;
  if (s.timerRAF !== null) cancelAnimationFrame(s.timerRAF);
  // The readout only ever changes once a second, so that is how often it is
  // announced — a frame that shows the same text is not news.
  let shown = "";
  const tick = (): void => {
    const timer = Math.floor((performance.now() - s.startedAt) / 1000) + "s";
    if (timer !== shown) {
      shown = timer;
      emit({ type: "stats", patch: { timer } });
    }
    s.timerRAF = requestAnimationFrame(tick);
  };
  tick();
}

export function stopTimer(): void {
  if (ctx.state && ctx.state.timerRAF !== null) cancelAnimationFrame(ctx.state.timerRAF);
}
