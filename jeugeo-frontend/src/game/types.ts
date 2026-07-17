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
  // france-geojson regions/departments
  nom?: string;
  code?: string;
  // Natural Earth admin-1 (US states)
  admin?: string;
  type_en?: string;
  name?: string;
  name_fr?: string;
}

/** A playable/context map feature (country, region, department or US state). */
export type Zone = GeoJSON.Feature<GeoJSON.Geometry, ZoneProps>;

/** A city to locate in "place the city" modes. */
export interface City {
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

/** A non-continent game mode (French regions/departments/cities, US states). */
export interface Mode {
  label: string;
  group: string;
  count: number;
  bbox: BBox;
  url?: string;
  name?: (f: Zone) => string;
  /** Draw these grouping borders on top to help orient (e.g. regions over departments). */
  overlay?: string;
  /** "place" = locate-by-click; absent = click-the-shape. */
  kind?: "place";
  cities?: City[];
  dmax?: number;
  /** Country whose blob to hide because the sub-national features cover it. */
  cover?: string;
  filter?: (f: Zone) => boolean;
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

/** A registered player. */
export interface Player {
  id: string;
  name: string;
  createdAt: number;
}

/** A finished game, persisted to localStorage. */
export interface Game {
  v: number;
  id: string;
  playerId: string | null;
  date: number;
  continent: string;
  kind: string;
  avgDistKm: number | null;
  score: number;
  found: number;
  total: number;
  perfect: number;
  wrong: number;
  avgTimeMs: number;
  durationMs: number;
  rounds: RoundData[];
}

/** Per-player game options. */
export interface Options {
  attempts: number;
  lockSolved: boolean;
}

/** The persisted store (localStorage). */
export interface Store {
  players: Player[];
  currentId: string | null;
  games: Game[];
  options?: Options;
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
  kind?: "place";
  cities?: City[];
  basemap?: Zone[];
  dmax?: number;
  projection?: GeoProjection | null;
  distances?: number[];
}
