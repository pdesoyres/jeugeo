// The game's entry point: the one module the app imports to have a game at all.
// Everything else under ./ is reached through it or through <gq-play>, which is
// what keeps this directory a leaf — the app names `game/game.ts`, not the pieces.
//
// There is little to do here on purpose. The game has no boot sequence: a mode
// starts when <gq-play> is routed to, and the map's <svg> is already in the
// document. What is left is the global stylesheet and the one surface that lives
// outside the shell entirely.
import "./styles/index.css";
import { fxResize } from "./lib/fx.ts";

// ---------- celebrations canvas sizing ----------
// A full-viewport canvas outside the shell, so nothing lays it out: it is sized
// by hand, now and on every resize. Nothing draws on it but lib/fx.
window.addEventListener("resize", fxResize);
fxResize();
