// Routing model for deep linking. Every overlay screen and every playable mode
// has a shareable URL; the browser back/forward buttons work. The <gq-app>
// component owns the actual Router and registers it here so any module can
// navigate programmatically.
import type { Router } from "@lit-labs/router";

/** Route path builders — the single source of truth for the app's URLs. */
export const paths = {
  menu: "/",
  login: "/login",
  /** "Mon compte", on its profiles tab — the page's default. */
  account: "/account",
  /** The same page, arriving to create a profile: the caret goes in the field. */
  accountNewProfile: "/account?new",
  /** Its three other tabs: the ways in, the devices already in, and deleting it. */
  accountConnections: "/account/connections",
  accountDevices: "/account/devices",
  accountDelete: "/account/delete",
  /**
   * Where the deletion link lands, token in the query string. Reachable signed in or
   * not — the mail is opened wherever it is opened — and a screen of its own rather
   * than the tab above: that one asks for the link, this one spends it.
   */
  confirmDelete: "/account/delete/confirm",
  /** Blocking screen for accounts that still sign in with their old pseudo. */
  claimEmail: "/account/email",
  /** Blocking screen for an address claimed but never proved: the activation link. */
  verifyEmail: "/account/verify",
  /** "Confirmez votre identité" — the step-up screen sensitive operations route to. */
  confirmIdentity: "/account/confirm",
  /** "Mot de passe oublié" — where one asks for a reset link, from the login screen. */
  forgotPassword: "/password/forgot",
  /** Where that link lands, token in the query string. Reachable signed in or not. */
  resetPassword: "/password/reset",
  /** "Qui joue ?" — the profile picker. */
  profiles: "/profiles",
  options: "/options",
  // Mode keys are hierarchical (`capitales/europe`) and made of URL-safe slugs, so
  // they go into a path as they are — two segments, nothing to encode. A key with
  // no slash names a *group*, and these three URLs all accept one: the whole group
  // of modes, rather than one of them (see game/data/modes.ts).
  stats: (mode = "all"): string => `/stats/${mode}`,
  leaderboard: (mode = "all"): string => `/leaderboard/${mode}`,
  /** A mode plays it; a group key opens the menu narrowed to that group's card. */
  play: (mode: string): string => `/play/${mode}`,
};

/**
 * First path segments a `?next=` may name — the backend's own list, `NEXT_ALLOWLIST`
 * in `jeugeo-backend/src/auth/oauth-flow.ts`. The two have to agree: the same value
 * is handed to the OAuth start route, which sanitises it again on its side.
 */
const NEXT_ALLOWLIST = new Set([
  "",
  "account",
  "profiles",
  "options",
  "login",
  "stats",
  "leaderboard",
]);

/**
 * Sanitise a return path taken out of the query string, falling back to `fallback`.
 *
 * A `?next=` is attacker-supplied by construction — it rides in a URL somebody can
 * be mailed — and it ends up in an `<a href>` and in `navigate()`, so it may only
 * ever name a screen of ours. This is `safeNext` from `auth/oauth-flow.ts` restated
 * on this side, for the reason `core/validation.ts` restates the API's rules: the
 * value is acted on here long before the backend sees it.
 *
 * Hence the same three refusals before the allow list, all of them values that pass
 * a plain `startsWith("/")` and still leave the origin: protocol-relative URLs
 * (`//evil.example`), backslashes (which some browsers normalise to `/`), and
 * userinfo (`/@evil.example`).
 */
export function safeNext(raw: string | null, fallback: string): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 128) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("\\") || raw.includes("@")) return fallback;
  const first = raw.slice(1).split(/[/?#]/, 1)[0] ?? "";
  return NEXT_ALLOWLIST.has(first) ? raw : fallback;
}

let router: Router | null = null;

/** Registered by <gq-app> once its Router exists. */
export function setRouter(r: Router): void {
  router = r;
}

/**
 * Navigate to a path: push it onto the history stack and resolve the route.
 * (@lit-labs/router only auto-resolves on link clicks and popstate, so
 * programmatic navigation pushes state itself.)
 *
 * The address bar gets the whole path, query included — a screen reads its own
 * `?next=` / `?linked=` out of `location.search`. The *router* only ever gets the
 * pathname: it matches URL patterns, so a query handed to it counts as part of the
 * path to match, every route misses, and the catch-all answers instead — the menu,
 * drawn in place of the screen asked for, at the URL of that screen. (A link click
 * never hit this: @lit-labs/router's own handler resolves `anchor.pathname`.)
 */
export function navigate(path: string): void {
  const { pathname, search } = new URL(path, location.origin);
  // Already there — avoid a redundant history entry. The query counts: the same
  // screen with another `next` is another screen.
  if (pathname === location.pathname && search === location.search) return;
  history.pushState({}, "", path);
  void router?.goto(pathname);
}

/** Re-resolve the current URL in place (e.g. to refresh a screen after switching account). */
export function reloadRoute(): void {
  void router?.goto(location.pathname);
}
