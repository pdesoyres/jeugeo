// The app's own types: the account and the ways into it, the profiles, what the
// API stores of a finished game, and what the header shows. Nothing here knows
// anything about maps or turn loops — the game's types live one level down, in
// game/core/types.ts, which imports the few it shares with this file.

/** Raw outcome of one round, stored so any stat can be recomputed later. */
export interface RoundData {
  code: string | null;
  name: string;
  found: boolean;
  attempts?: number; // click-the-shape modes
  distKm?: number; // place modes
  timeMs: number;
  points: number;
}

/** Per-profile game options. */
export interface Options {
  attempts: number;
  lockSolved: boolean;
}

/** A player inside an account: the display name (unique base-wide) and its options. */
export interface Profile {
  id: string;
  name: string;
  options: Options;
}

/** The signed-in account: credentials only, no display name. */
export interface Account {
  /** null while a pre-e-mail account hasn't claimed one yet. */
  email: string | null;
  /**
   * Whether anyone ever proved to read that address. False means an activation link
   * is waiting in a mailbox: the account can do nothing but confirm it, correct it,
   * or sign out.
   */
  emailVerified: boolean;
  /** The old pseudo of a not-yet-migrated account (null once the e-mail is verified). */
  legacyLogin: string | null;
}

/** A way of signing into an account. The password is one of them. */
export type AuthProvider = "password" | "google" | "github";

/** One sign-in method as the account screen shows it (no secret, no identity id). */
export interface AuthMethod {
  provider: AuthProvider;
  /** A handle or an address, as the provider gave it. Purely for display. */
  label: string | null;
  email: string | null;
  /** ISO date. */
  addedAt: string;
}

/** Everything the "sign-in methods" section of the account screen needs. */
export interface AuthMethodsPayload {
  methods: AuthMethod[];
  /** False on the last remaining method: removing it would lock the account out. */
  canRemove: boolean;
  /** Whether the last authentication is recent enough to change any of this. */
  fresh: boolean;
  /** Configured providers not linked yet — the "＋ Link …" buttons to offer. */
  linkable: AuthProvider[];
}

/**
 * An open session of this account, as the "Appareils" tab lists it: enough to
 * recognise a device, and a handle to end it with. The browser and the platform come
 * apart, because the sentence they make ("Firefox sur Linux") is French copy and that
 * lives here; either is null when the server recognised nothing rather than guessing.
 */
export interface SessionDevice {
  id: string;
  /** The session asking — the row that must not read as somebody else's. */
  current: boolean;
  browser: string | null;
  platform: string | null;
  ip: string | null;
  /** ISO dates. */
  lastSeenAt: string;
  createdAt: string;
}

export interface SessionsPayload {
  sessions: SessionDevice[];
}

/** Which external providers this server can sign people in with. */
export interface ProvidersPayload {
  providers: AuthProvider[];
}

/** The session as the API sees it: one account, its profiles, and who is playing. */
export interface SessionPayload {
  account: Account | null;
  profiles: Profile[];
  currentProfileId: string | null;
}

/** A finished game, as stored/returned by the API (owned by a profile). */
export interface Game {
  id: string;
  date: number; // epoch ms
  continent: string; // mode key
  kind: string;
  score: number;
  found: number;
  total: number;
  perfect: number;
  wrong: number;
  avgTimeMs: number;
  avgDistKm: number | null;
  durationMs: number;
  rounds: RoundData[];
}

/** One row of a leaderboard: a profile's best value on a mode (or efficiency). */
export interface LeaderboardEntry {
  name: string;
  value: number;
  games: number;
}

/** Personal + world best score on a mode, for the header readouts. */
export interface Records {
  best: number;
  bestAll: number;
}

/** Which primary-nav tab is the current page (the underlined one), or null. */
export type ActiveNav = "menu" | "rank" | "stats" | "options";

/** One row of the profile switcher in the header. */
export interface ProfileEntry {
  id: string;
  name: string;
}

/**
 * The session as the header shows it: who is playing, and who else could. A view
 * of core/session.ts, held by the shell and handed to <gq-hud> as a property.
 * `name` is null when nobody is playing yet (logged out, or an account that still
 * has to claim an e-mail / pick a profile).
 */
export interface SessionView {
  name: string | null;
  profiles: ProfileEntry[];
  currentId: string | null;
}

/**
 * The header's readouts. Everything here is already formatted for display: the
 * HUD draws it and knows nothing of the game that produced it.
 */
export interface HudStats {
  /** "12/50" — how far along the game is. */
  progress: string;
  /** What is being counted ("Pays", "Capitales"…). */
  progressLabel: string;
  score: string;
  timer: string;
  best: number;
  bestAll: number;
}

/** The header's readouts before (and between) games. */
export const EMPTY_STATS: HudStats = {
  progress: "0/0",
  progressLabel: "Pays",
  score: "0",
  timer: "0s",
  best: 0,
  bestAll: 0,
};

/**
 * A one-shot visual effect, as a property. An animation isn't state — replaying
 * it needs a *change*, so the token carries a counter the emitter bumps every
 * time; the component reacts to the token being a new object, not to its value.
 */
export interface Pulse<T> {
  value: T;
  n: number;
}
