// The imperative "game surface" (map, prompt, gate, toolbar) lives in light DOM
// and is toggled here as routes change. Overlay routes hide it behind their
// dialog; the menu route additionally resets the header.
import { ctx, svg } from "./context.ts";
import { $ } from "./dom.ts";
import { resetHeader, setToolbar, stopTimer } from "./hud.ts";

/** Hide the game surface so an overlay dialog can take over. */
export function enterOverlaySurface(): void {
  stopTimer();
  ctx.inGame = false;
  $("#prompt").style.display = "none";
  setToolbar(false);
  $("#gate").style.display = "none";
  svg.style("display", "none");
}

/** Overlay reset for the start menu: also clears the header stats. */
export function enterMenuSurface(): void {
  enterOverlaySurface();
  resetHeader();
}
