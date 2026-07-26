// The imperative "game surface" (map, prompt, gate, toolbar) lives in light DOM
// and is toggled here as routes change. Overlay routes hide it behind their
// screen; the menu route additionally resets the header.
import { ctx, svg } from "../core/context.ts";
import { hideCards, hideGate, resetHeader, setToolbar, stopTimer } from "./ui.ts";

/** Hide the game surface so an overlay screen can take over. */
export function enterOverlaySurface(): void {
  stopTimer();
  ctx.inGame = false;
  hideCards();
  hideGate();
  setToolbar(false);
  svg.style("display", "none");
}

/** Overlay reset for the start menu: also clears the header stats. */
export function enterMenuSurface(): void {
  enterOverlaySurface();
  resetHeader();
}
