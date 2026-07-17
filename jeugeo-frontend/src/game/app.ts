// Game bootstrap: register the components and wire the global interactions
// (nav → routes, start gate, Escape, resize, the "F" fireworks shortcut). Data
// loading and screen routing are owned by <gq-app>; imported once from main.ts.
import "./components/gq-hud.ts"; // registers <gq-hud>
import "./components/gq-toolbar.ts"; // registers <gq-toolbar>
import "./components/gq-app.ts"; // registers <gq-app> (+ the screen components)
import type { NavTarget } from "./components/gq-hud.ts";
import { playFanfare } from "./audio.ts";
import { ctx } from "./context.ts";
import { $ } from "./dom.ts";
import { fxResize, launchFireworks } from "./fx.ts";
import { drawMap } from "./map.ts";
import { drawPlaceMap } from "./place.ts";
import { runCountdown } from "./play.ts";
import { navigate, paths } from "./router.ts";

// ---------- header nav (gq-hud → routes) ----------
const NAV: Record<NavTarget, string> = {
  player: paths.players,
  rank: paths.leaderboard("all"),
  stats: paths.stats("all"),
  options: paths.options,
};
document.addEventListener("gq-nav", (e) => navigate(NAV[(e as CustomEvent<NavTarget>).detail]));

$("#gate-start").addEventListener("click", () => runCountdown());

// ---------- toolbar (gq-toolbar) ----------
document.addEventListener("gq-quit", () => navigate(paths.menu));

// Escape returns to the menu (closes a dialog or quits the current game).
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") navigate(paths.menu);
});

window.addEventListener("resize", () => {
  const s = ctx.state;
  if (!s || !ctx.inGame) return;
  if (s.kind === "place") drawPlaceMap(s.basemap!);
  else drawMap(s.feats, s.continent);
});

// Press "F" to fire the grand finale fireworks at any time (skips when typing).
window.addEventListener("keydown", (e) => {
  if (e.key !== "f" && e.key !== "F") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  launchFireworks();
  playFanfare(true);
});

// ---------- celebrations canvas sizing ----------
window.addEventListener("resize", fxResize);
fxResize();
