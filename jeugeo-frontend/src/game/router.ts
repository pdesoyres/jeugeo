// Routing model for deep linking. Every overlay screen and every playable mode
// has a shareable URL; the browser back/forward buttons work. The <gq-app>
// component owns the actual Router and registers it here so any module can
// navigate programmatically.
import type { Router } from "@lit-labs/router";

/** Route path builders — the single source of truth for the app's URLs. */
export const paths = {
  menu: "/",
  login: "/connexion",
  account: "/compte",
  options: "/options",
  stats: (mode = "all"): string => `/stats/${encodeURIComponent(mode)}`,
  leaderboard: (mode = "all"): string => `/classement/${encodeURIComponent(mode)}`,
  play: (mode: string): string => `/jouer/${encodeURIComponent(mode)}`,
};

let router: Router | null = null;

/** Registered by <gq-app> once its Router exists. */
export function setRouter(r: Router): void {
  router = r;
}

/**
 * Navigate to a path: push it onto the history stack and resolve the route.
 * (@lit-labs/router only auto-resolves on link clicks and popstate, so
 * programmatic navigation pushes state itself.)
 */
export function navigate(path: string): void {
  if (location.pathname === path) return; // already there — avoid a redundant history entry
  history.pushState({}, "", path);
  void router?.goto(path);
}
