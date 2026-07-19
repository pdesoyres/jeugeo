// Game bootstrap: register the components and wire the global interactions
// (nav → routes, start gate, Escape, resize, the "F" fireworks shortcut). Data
// loading and screen routing are owned by <gq-app>; imported once from main.ts.
import "./components/gq-hud.ts"; // registers <gq-hud>
import "./components/gq-toolbar.ts"; // registers <gq-toolbar>
import "./components/gq-prompt.ts"; // registers <gq-prompt> (live question card)
import "./components/gq-recap.ts"; // registers <gq-recap> (end-of-game recap)
import "./components/gq-gate.ts"; // registers <gq-gate> (start gate + countdown)
import "./components/gq-app.ts"; // registers <gq-app> (+ the screen components)
import type { NavTarget } from "./components/gq-hud.ts";
import { playFanfare } from "./lib/audio.ts";
import { ctx } from "./core/context.ts";
import { fxResize, launchFireworks } from "./lib/fx.ts";
import { renderPlayerChip } from "./engine/ui.ts";
import { drawMap, placeCapital } from "./engine/map.ts";
import { drawPlaceMap } from "./engine/place.ts";
import { runCountdown, startGame } from "./engine/play.ts";
import { navigate, paths, reloadRoute } from "./core/router.ts";
import { isAuthed, removeAccount, switchAccount } from "./core/session.ts";

// ---------- header nav (gq-hud → routes) ----------
const NAV: Record<NavTarget, string> = {
  player: paths.account,
  rank: paths.leaderboard("all"),
  stats: paths.stats("all"),
  options: paths.options,
};
document.addEventListener("gq-nav", (e) => navigate(NAV[(e as CustomEvent<NavTarget>).detail]));

// Clicking the HUD title returns to the menu (home).
document.addEventListener("gq-home", () => navigate(paths.menu));

// ---------- account switcher (gq-hud dropdown) ----------
// Re-resolve the menu so its options-dependent copy reflects the active account.
function refreshMenu(): void {
  if (location.pathname === paths.menu) reloadRoute();
  else navigate(paths.menu);
}
document.addEventListener("gq-switch", (e) => {
  void (async () => {
    await switchAccount((e as CustomEvent<number>).detail);
    renderPlayerChip();
    refreshMenu();
  })();
});
document.addEventListener("gq-remove", (e) => {
  void (async () => {
    await removeAccount((e as CustomEvent<number>).detail);
    renderPlayerChip();
    if (isAuthed()) refreshMenu();
    else navigate(paths.login);
  })();
});
document.addEventListener("gq-add-account", () => navigate(paths.addAccount));

// The start gate's "Commencer" button (gq-gate) kicks off the countdown.
document.addEventListener("gq-start", () => runCountdown());

// ---------- toolbar (gq-toolbar) + end-of-game recap (gq-recap) ----------
// gq-quit (toolbar "Quitter" and the recap's "Continent") returns to the menu.
document.addEventListener("gq-quit", () => navigate(paths.menu));
// The recap's replay/stats buttons carry the mode key so the app can route them.
document.addEventListener("gq-replay", (e) => startGame((e as CustomEvent<string>).detail));
document.addEventListener("gq-recap-stats", (e) =>
  navigate(paths.stats((e as CustomEvent<string>).detail)),
);

// Escape quits an in-progress game back to the menu. The overlay screens
// (classement / stats / options) are full pages, not dialogs, so Escape does not
// dismiss them — you navigate away via their tabs or the HUD.
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ctx.inGame) navigate(paths.menu);
});

window.addEventListener("resize", () => {
  const s = ctx.state;
  if (!s || !ctx.inGame) return;
  if (s.kind === "place") drawPlaceMap(s.basemap!);
  else {
    drawMap(s.feats, s.continent);
    // Capitals mode: the redraw wiped the placed capitals — restore them.
    if (s.kind === "capital") s.placedCaps?.forEach(placeCapital);
  }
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
