// Shared mutable runtime state for the game modules. Kept in one place so the
// rendering, turn loop and screens can read/write the same game without passing
// everything through every call. This is the d3 boundary: selections are heavily
// generic, so we use one permissive alias rather than threading four type
// parameters everywhere.
import { select, type Selection } from "d3";
import { $game, setGame } from "./stores.ts";
import type { GameState, Zone } from "./types.ts";

// oxlint-disable-next-line typescript/no-explicit-any
export type D3Selection = Selection<any, any, any, any>;

export interface Ctx {
  /** World-country features once loaded (the continents' source data). */
  allFeatures: Zone[] | null;
  /** The <g> currently holding the map paths. */
  g: D3Selection | null;
  /** The game in progress, or null on a menu/dialog screen. */
  state: GameState | null;
  /** feats index -> [x, y] screen position, for end-of-game labels. */
  labelPos: Record<number, [number, number]>;
  /** feats index -> [x, y] screen position of its capital (capitals mode). */
  capPos: Record<number, [number, number]>;
  /** Bumped on every screen (re)entry, to cancel a pending countdown. */
  runToken: number;
  /** True while a game is running (the overlay is hidden) — drives resize redraws. */
  inGame: boolean;
}

// The rendering/runtime plumbing lives here; the game *domain* lives in the
// {@link $game} store. `state` is a thin accessor onto that store so the turn
// loop can keep reading/mutating `ctx.state` while the store stays the source of
// truth. Mutating its fields is in-place (call `notifyGame()` after); assigning
// `ctx.state` swaps the game (a fresh one, or null to clear).
export const ctx: Ctx = {
  allFeatures: null,
  g: null,
  labelPos: {},
  capPos: {},
  runToken: 0,
  inGame: false,
  get state(): GameState | null {
    return $game.get();
  },
  set state(value: GameState | null) {
    setGame(value);
  },
};

/** The map's root <svg> selection (the element exists in the static HTML). */
export const svg: D3Selection = select("#map");
