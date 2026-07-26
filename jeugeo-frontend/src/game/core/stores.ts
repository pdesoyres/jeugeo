// Central state for the game, as nanostores. This is the separation between the
// game logic and the UI: the engine writes stores, the Lit components subscribe
// to them (via @nanostores/lit's StoreController) and re-render themselves —
// nothing pushes properties into the components anymore. engine/ui.ts is the
// only writer of these stores from game logic; the components are readers.
import { atom, map } from "nanostores";
import type { ActiveNav, FeedbackKind, GameState, ProfileEntry, RecapData } from "./types.ts";

// ---------- domain: the game in progress ----------

/** The game in progress (single source of truth), or null on a menu/dialog screen. */
export const $game = atom<GameState | null>(null);

/**
 * Reactivity signal for the in-place mutations the turn loop makes on the game.
 * The game object keeps a *stable identity* for a whole game so the engine can
 * hold a `const s = ctx.state` and mutate its fields (score, idx, lives…) freely;
 * we bump this counter to tell subscribers "re-read $game" instead of cloning the
 * object on every change (which would strand the engine's captured references).
 */
export const $gameTick = atom(0);

/** Replace the game (new game, or null to clear) and signal subscribers. */
export function setGame(state: GameState | null): void {
  $game.set(state);
  $gameTick.set($gameTick.get() + 1);
}

/** Signal that the current game object was mutated in place (score, lives, idx…). */
export function notifyGame(): void {
  $gameTick.set($gameTick.get() + 1);
}

// ---------- header (gq-hud) ----------
// The live score & progress derive from $game; everything else the header shows
// is owned here (records, the running clock, the current label and open tab).

export interface HudState {
  progressLabel: string;
  timer: string;
  best: number;
  bestAll: number;
  activeNav: ActiveNav | null;
}

export const $hud = map<HudState>({
  progressLabel: "Pays",
  timer: "0s",
  best: 0,
  bestAll: 0,
  activeNav: null,
});

// ---------- profile switcher (gq-hud) ----------
// A view mirror of core/session, so the header re-renders when the profiles or the
// active one change. `name` is null when nobody is playing yet (logged out, or an
// account that still has to claim an e-mail / pick a profile).

export interface SessionView {
  name: string | null;
  profiles: ProfileEntry[];
  currentId: string | null;
}

export const $session = map<SessionView>({ name: null, profiles: [], currentId: null });

// ---------- question card (gq-prompt) ----------
// lives / maxLives derive from $game; the text below is set by the turn loop.

export interface PromptState {
  label: string;
  targetName: string;
  flagUrl: string;
  feedback: string;
  feedbackKind: FeedbackKind;
}

export const $prompt = map<PromptState>({
  label: "",
  targetName: "",
  flagUrl: "",
  feedback: "",
  feedbackKind: "",
});

// ---------- the cartouche cards (gq-prompt / gq-recap) ----------

/** Which cartouche card is visible: the live prompt during play, the recap at the end. */
export const $cards = atom<"none" | "prompt" | "recap">("none");

/** The finished-game recap payload (shown when {@link $cards} is "recap"). */
export const $recap = atom<RecapData | null>(null);

// ---------- start gate (gq-gate) ----------

export interface GateState {
  open: boolean;
  count: string;
}

export const $gate = map<GateState>({ open: false, count: "" });

// ---------- action bar (gq-toolbar) ----------

/** Whether the in-game action bar ("Quitter") is shown. */
export const $toolbar = atom(false);
