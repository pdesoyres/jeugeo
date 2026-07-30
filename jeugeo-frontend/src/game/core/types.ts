// Types for the GéoQuizz game modules: the map features they quiz on, the modes
// that frame them, the game in progress, and what the surface drawn over the map
// shows. GeoJSON.* comes from the global namespace declared by @types/geojson.
//
// The few shapes shared with the rest of the app come from core/types.ts — what
// a finished round stores, what a leaderboard row is, what the header reads.
import type { GeoProjection } from "d3";
import type { LeaderboardEntry, RoundData } from "../../core/types.ts";
import type { IconName } from "../../design-system/icons.ts";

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

/**
 * A family of modes — the first half of every mode key (`capitales/europe`), a
 * card in the menu, a section of the mode dropdown, and a filter of its own on
 * the stats and the leaderboard. See `data/modes.ts` for the whole catalogue.
 */
export interface ModeGroup {
  /** The key's first segment: lowercase, no accent, URL-safe. */
  key: string;
  /** What the group asks for ("Capitales"); the first half of every mode label. */
  label: string;
  /**
   * Its icon, named in the one bank the app draws from — see
   * design-system/icons.ts. A name and not a glyph: the menu, the dropdown and
   * the page heading all draw the same group, and each of them draws it at its
   * own size and in its own colour, which an emoji could never be made to do.
   */
  icon: IconName;
  /** The instruction every mode of the group shares ("Cliquez sur le pays"). */
  hint: string;
  /** What its modes count, unless one says otherwise ("capitales", "pays"). */
  unit: string;
}

/**
 * One playable mode, keyed `<groupe>/<mode>` in `MODES`. Its group is the key's
 * first segment — never stored twice.
 */
export interface Mode {
  /** What tells it apart from its siblings ("Europe", "Junior") — see data/modes.ts. */
  label: string;
  /** How many zones it quizzes. Absent for country modes: theirs is counted live. */
  count?: number;
  /** What `count` counts, when the group's own word won't do ("villes faciles"). */
  unit?: string;
  /** Framing box. Omitted for capital/flag/country modes, which frame their continent. */
  bbox?: BBox;
  url?: string;
  name?: (f: Zone) => string;
  /** Draw these grouping borders on top to help orient (e.g. regions over departments). */
  overlay?: string;
  /**
   * "country" = click-the-country of a continent; "place" = locate-by-click;
   * "capital" = click-the-country-of-a-capital; "flag" = click-the-country-of-a-flag;
   * "sea" = click-the-shape, on water instead of land; "river" = click-the-line,
   * on a course drawn over the land; absent = click-the-shape, on fetched data.
   */
  kind?: "country" | "place" | "capital" | "flag" | "sea" | "river";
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
  /** Source continent for country/capital/flag/river modes: which one to quiz and frame. */
  continent?: string;
}

/** Which cartouche card the game surface shows: the live prompt, or the recap. */
export type Cards = "none" | "prompt" | "recap";

/** What the live question card (<gq-prompt>) shows. */
export interface PromptView {
  /** The instruction line ("Cliquez sur"…). */
  label: string;
  /** The name to find (empty in flags mode, which shows an image instead). */
  target: string;
  flagUrl: string;
  lives: number;
  maxLives: number;
  feedback: string;
  feedbackKind: FeedbackKind;
}

export const EMPTY_PROMPT: PromptView = {
  label: "",
  target: "",
  flagUrl: "",
  lives: 0,
  maxLives: 0,
  feedback: "",
  feedbackKind: "",
};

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
