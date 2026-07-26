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
  /**
   * Bumped when a game starts or is left. Every deferred step of the turn loop
   * captures it and gives up if it no longer matches — which is how a countdown,
   * a pause between two questions or an in-flight fetch stops mattering.
   */
  runToken: number;
}

// The game object keeps a *stable identity* for a whole game, so the turn loop
// can hold a `const s = ctx.state` and mutate its fields (score, idx, lives…)
// freely. Nothing subscribes to it: what the screen shows is announced by
// engine/events.ts, which reads the numbers out of here as it goes.
export const ctx: Ctx = {
  allFeatures: null,
  g: null,
  state: null,
  labelPos: {},
  capPos: {},
  runToken: 0,
};

/** The map's root <svg> selection (the element exists in the static HTML). */
export const svg: D3Selection = select("#map");

/**
 * The box the map fills, in CSS pixels. The <svg> stays in light DOM (d3 owns
 * it) and is slotted into the shell's <main>, so measuring the element itself —
 * rather than looking its container up by selector — keeps working wherever the
 * shell puts it. Only meaningful once the map is shown: a hidden svg measures 0.
 */
export function mapBox(): { W: number; H: number } {
  const { width, height } = (svg.node() as SVGSVGElement).getBoundingClientRect();
  return { W: width, H: height };
}
