// Shared types for the GéoQuizz game modules. GeoJSON.* comes from the global
// namespace declared by @types/geojson.
import type { GeoProjection } from "d3";

/** Longitude/latitude bounding box: [[west, south], [east, north]]. */
export type BBox = [[number, number], [number, number]];

/**
 * Properties we read off the various GeoJSON sources (Natural Earth world &
 * admin-1, france-geojson). The index signature keeps the type assignable to
 * d3's GeoJsonProperties while the named members stay typed where we use them.
 */
export interface ZoneProps {
  [key: string]: string | number | null | undefined;
  // Natural Earth world countries
  SOVEREIGNT?: string;
  ADMIN?: string;
  CONTINENT?: string;
  NAME?: string;
  NAME_FR?: string;
  ISO_A3?: string;
  ADM0_A3?: string; // Natural Earth admin-0 code — the join key to capitals (populated places)
  ISO_A2?: string;
  ISO_A2_EH?: string; // alpha-2 code, "EH" variant fixes the entries left as "-99" (France, Norway, Kosovo) — the flag key
  // france-geojson regions/departments
  nom?: string;
  code?: string;
  // Natural Earth admin-1 (US states)
  admin?: string;
  type_en?: string;
  name?: string;
  name_fr?: string;
  // Natural Earth marine areas (seas modes), normalised in data/seas.ts
  MARINE?: string; // "ocean" | "sea" | "gulf" | "bay" | "strait" | "channel"
  // Rivers modes: set on the zones built in data/rivers.ts
  RIVER?: string;
}

/**
 * A curated river as the generated modules store it: a French name, the continent
 * it is quizzed on (absent in the France dataset) and its course as lon/lat lines.
 * Built into a zone by `data/rivers.ts`.
 */
export interface RawRiver {
  name: string;
  continent?: string;
  lines: GeoJSON.Position[][];
}

/** A playable/context map feature (country, region, department or US state). */
export type Zone = GeoJSON.Feature<GeoJSON.Geometry, ZoneProps>;

/** A city to locate in "place the city" modes. */
export interface City {
  name: string;
  lat: number;
  lon: number;
}

/** A capital city (name + coordinates), joined to a country by its admin-0 code. */
export interface Capital {
  name: string;
  lat: number;
  lon: number;
}

/** A detached inset panel pulled out of the main map at a larger scale. */
export interface Inset {
  title: string;
  region: BBox;
  view: BBox;
  corner?: "top-right";
}

/** A non-continent game mode (French regions/departments/cities, US states, capitals, flags). */
export interface Mode {
  label: string;
  group: string;
  count: number;
  /** Framing box. Omitted for capital modes, which reuse their continent's framing. */
  bbox?: BBox;
  url?: string;
  name?: (f: Zone) => string;
  /** Draw these grouping borders on top to help orient (e.g. regions over departments). */
  overlay?: string;
  /**
   * "place" = locate-by-click; "capital" = click-the-country-of-a-capital;
   * "flag" = click-the-country-of-a-flag; "sea" = click-the-shape, on water
   * instead of land; "river" = click-the-line, on a course drawn over the land;
   * absent = click-the-shape.
   */
  kind?: "place" | "capital" | "flag" | "sea" | "river";
  /**
   * Projection for the map. Mercator (the default) blows up near the poles, so
   * the modes reaching the Arctic / Antarctic ask for "equirectangular".
   */
  proj?: "equirectangular";
  cities?: City[];
  /** Seas mode: quiz only these zones (by NAME) instead of every water body. */
  seas?: ReadonlySet<string>;
  /**
   * Rivers mode: which dataset to load — "france", or a continent key to pull
   * that continent's slice out of the world dataset.
   */
  rivers?: string;
  /** Rivers mode: quiz only these rivers (by name) and draw the rest as context. */
  riverSubset?: ReadonlySet<string>;
  dmax?: number;
  /** Country whose blob to hide because the sub-national features cover it. */
  cover?: string;
  filter?: (f: Zone) => boolean;
  /** Source continent for capital/flag modes: which continent's countries to quiz/frame. */
  continent?: string;
}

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
  /** The old pseudo of a not-yet-migrated account (null once the e-mail is claimed). */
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

/** Which primary-nav tab is the current page (the underlined one), or null. */
export type ActiveNav = "menu" | "rank" | "stats" | "options";

/** One row of the profile switcher in the header. */
export interface ProfileEntry {
  id: string;
  name: string;
}

/** Feedback tone on the question card: colours the message (empty = neutral/hidden). */
export type FeedbackKind = "good" | "bad" | "warn" | "";

/** A new record beaten by a game, if any: world (global) or personal (perso). */
export type RecapRecord = "global" | "perso" | null;

/** Everything the end-of-game recap needs about a finished game. */
export interface RecapData {
  /** Title line (the mode label), also reused as the leaderboard heading. */
  heading: string;
  score: number;
  /** Primary stat lines (one `.rc-line` each). */
  lines: string[];
  /** The muted sub-line under the stats. */
  sub: string;
  /** Which record, if any, this game just beat. */
  record: RecapRecord;
  /** The mode leaderboard rows (pre-sorted by the API). */
  board: LeaderboardEntry[];
  /** The current profile's name, to highlight their row. */
  me: string;
  /** The mode key, carried in the replay/stats events so the app can route. */
  continent: string;
}

/** Personal + world best score on a mode, for the header readouts. */
export interface Records {
  best: number;
  bestAll: number;
}

/** Live state of the game in progress. Place-only fields are optional. */
export interface GameState {
  continent: string;
  feats: Zone[];
  order: number[];
  nameFn: (f: Zone) => string;
  idx: number;
  score: number;
  found: number;
  perfect: number;
  attempts: number;
  maxLives: number;
  lives: number;
  lockSolved: boolean;
  startedAt: number;
  locked: boolean;
  timerRAF: number | null;
  solveTimes: number[];
  missed: number[];
  wrong: number;
  rounds: RoundData[];
  gameStartedAt: number;
  bestBefore: number;
  bestAllBefore: number;
  // place-mode only
  kind?: "place" | "capital" | "flag";
  cities?: City[];
  basemap?: Zone[];
  dmax?: number;
  projection?: GeoProjection | null;
  distances?: number[];
  // capital-mode only: feat indices whose capital has been dropped on the map
  placedCaps?: number[];
}
