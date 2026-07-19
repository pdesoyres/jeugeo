// Shared mutable runtime state for the game modules. Kept in one place so the
// rendering, turn loop and screens can read/write the same game without passing
// everything through every call. This is the d3 boundary: selections are heavily
// generic, so we use one permissive alias rather than threading four type
// parameters everywhere.
import { select, type Selection } from "d3";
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

export const ctx: Ctx = {
  allFeatures: null,
  g: null,
  state: null,
  labelPos: {},
  capPos: {},
  runToken: 0,
  inGame: false,
};

/** The map's root <svg> selection (the element exists in the static HTML). */
export const svg: D3Selection = select("#map");
