// Game modes beyond the six continents: French regions, departments and cities,
// US states, and the per-continent capitals and flags modes. Their data is
// lazy-loaded and cached on first use.
import { capitalFor, loadCapitals } from "./capitals.ts";
import { CITIES_JUNIOR, CITIES_NORMAL } from "./cities.ts";
import { FR_BBOX, FR_URL, US_BBOX, US_STATES_URL, WORLD_BBOX } from "../core/constants.ts";
import { ctx } from "../core/context.ts";
import { CONTINENTS, isSovereign } from "./continents.ts";
import { flagCode } from "./flags.ts";
import { JUNIOR_SEAS, loadSeas } from "./seas.ts";
import { JUNIOR_RIVERS, loadRivers } from "./rivers.ts";
import type { Mode, Zone } from "../core/types.ts";

/**
 * Rivers quizzed per continent, as curated in `scripts/build-rivers.mjs`. Hard-coded
 * because the world dataset is only pulled in when a rivers mode is actually
 * played, and the menu has to size the modes before that.
 */
const RIVER_COUNTS: Record<string, number> = {
  Europe: 27,
  Asia: 30,
  Africa: 23,
  "North America": 24,
  "South America": 20,
  Oceania: 12,
};

// Number of quizzable countries per continent: sovereign states that also have a
// known capital / a known ISO flag code. The two differ slightly — a handful of
// states have one but not the other (Africa 54 vs 53, Oceania 13 vs 14).
const CAPITAL_COUNTS: Record<string, number> = {
  Europe: 45,
  Asia: 47,
  Africa: 54,
  "North America": 23,
  "South America": 12,
  Oceania: 13,
};
const FLAG_COUNTS: Record<string, number> = {
  Europe: 45,
  Asia: 47,
  Africa: 53,
  "North America": 23,
  "South America": 12,
  Oceania: 14,
};

// One mode per continent, keyed `<prefix>-<continent key>`. These reuse the
// click-the-shape map and framing of the country modes (via `continent`); only
// the prompt differs — a capital to name, or a flag to recognise.
function perContinent(
  prefix: string,
  group: string,
  kind: Mode["kind"],
  counts: Record<string, number>,
  extra: (key: string) => Partial<Mode> = () => ({}),
): Record<string, Mode> {
  return Object.fromEntries(
    CONTINENTS.map((c) => [
      `${prefix}-${c.key}`,
      {
        label: `${group} — ${c.label}`,
        group,
        kind,
        continent: c.key,
        count: counts[c.key] ?? 0,
        ...extra(c.key),
      },
    ]),
  );
}

const CAPITAL_MODES = perContinent("cap", "Capitales", "capital", CAPITAL_COUNTS);
const FLAG_MODES = perContinent("flag", "Drapeaux", "flag", FLAG_COUNTS);
// The playable shapes are the rivers, so every country stays on the map as the
// reference the player reads them against — hence `cover: ""`.
const RIVER_MODES = perContinent("riv", "Fleuves & rivières", "river", RIVER_COUNTS, (key) => ({
  rivers: key,
  cover: "",
}));

export const MODES: Record<string, Mode> = {
  ...CAPITAL_MODES,
  ...FLAG_MODES,
  ...RIVER_MODES,
  // The two France flavours. Both frame metropolitan France and draw the whole
  // river network; the junior one only quizzes the shortlist, and the rest of the
  // network stays on the map as context — the same treatment the junior seas mode
  // gives the water it leaves out.
  "riv-fr-junior": {
    label: "Fleuves & rivières — France — Junior",
    group: "Fleuves & rivières",
    kind: "river",
    cover: "",
    rivers: "france",
    riverSubset: JUNIOR_RIVERS,
    count: JUNIOR_RIVERS.size,
    bbox: FR_BBOX,
  },
  "riv-fr": {
    label: "Fleuves & rivières — France",
    group: "Fleuves & rivières",
    kind: "river",
    cover: "",
    rivers: "france",
    count: 33,
    bbox: FR_BBOX,
  },
  // Played on the familiar planisphere. `cover: ""` keeps every country on the
  // map: here the land is the reference the player reads the water from.
  // Mercator would blow the polar seas up past any usable scale, hence
  // equirectangular. Bering, Chukchi and Ross straddle the ±180° cut and are
  // drawn as two halves at opposite edges — still one clickable shape each.
  "mers-junior": {
    label: "Mers & océans — Junior",
    group: "Mers & océans",
    kind: "sea",
    cover: "",
    seas: JUNIOR_SEAS,
    count: JUNIOR_SEAS.size,
    bbox: WORLD_BBOX,
    proj: "equirectangular",
  },
  mers: {
    label: "Mers & océans",
    group: "Mers & océans",
    kind: "sea",
    cover: "",
    count: 76,
    bbox: WORLD_BBOX,
    proj: "equirectangular",
  },
  "fr-regions": {
    label: "Régions de France",
    group: "France",
    count: 13,
    bbox: FR_BBOX,
    url: FR_URL + "regions-version-simplifiee.geojson",
    name: (f) => f.properties.nom ?? "",
  },
  "fr-departements": {
    label: "Départements de France",
    group: "France",
    count: 96,
    bbox: FR_BBOX,
    url: FR_URL + "departements-version-simplifiee.geojson",
    name: (f) => `${f.properties.nom} (${f.properties.code})`,
    overlay: "fr-regions", // draw region borders on top to help
  },
  "fr-villes-junior": {
    label: "Villes — Junior",
    group: "France",
    kind: "place", // locate-by-click mode, not click-the-shape
    cities: CITIES_JUNIOR,
    dmax: 650, // forgiving: full points fade out over 650 km
    count: CITIES_JUNIOR.length,
    bbox: FR_BBOX,
  },
  "fr-villes": {
    label: "Villes de France",
    group: "France",
    kind: "place",
    cities: CITIES_NORMAL,
    dmax: 450, // demands real precision
    count: CITIES_NORMAL.length,
    bbox: FR_BBOX,
  },
  "us-etats": {
    label: "États des États-Unis",
    group: "États-Unis",
    count: 50,
    bbox: US_BBOX,
    url: US_STATES_URL,
    cover: "United States of America", // hide the country blob; states cover it
    // Keep only the 50 states (drop DC, a Federal District, and other countries).
    filter: (f) =>
      f.properties.admin === "United States of America" && f.properties.type_en === "State",
    name: (f) => f.properties.name_fr || f.properties.name || "",
  },
};

/** Human label for a continent key or a mode key. */
export function continentLabel(key: string): string {
  const cont = CONTINENTS.find((c) => c.key === key);
  return cont ? cont.label : (MODES[key]?.label ?? key);
}

/** The name accessor for a mode (or the default world-country accessor). */
export function nameFnFor(key: string): (f: Zone) => string {
  const mode = MODES[key];
  if (mode?.name) return mode.name;
  return (f) => f.properties.NAME_FR || f.properties.NAME || "";
}

// Fetched GeoJSON features per mode key, cached after first load.
export const modeCache: Record<string, Zone[]> = {};

// Resolve a mode's playable features. Continents are already loaded (filtered from
// the world data); France/US data is fetched once and cached.
export function getModeFeatures(key: string, cb: (feats: Zone[]) => void): void {
  const mode = MODES[key];
  if (!mode) {
    return cb(
      (ctx.allFeatures ?? []).filter((f) => f.properties.CONTINENT === key && isSovereign(f)),
    );
  }
  const cached = modeCache[key];
  if (cached) return cb(cached);
  // Capitals mode: the continent's sovereign countries that have a known capital.
  if (mode.kind === "capital") {
    loadCapitals()
      .then(() => {
        const feats = (ctx.allFeatures ?? []).filter(
          (f) => f.properties.CONTINENT === mode.continent && isSovereign(f) && capitalFor(f),
        );
        modeCache[key] = feats;
        cb(feats);
      })
      .catch((err: unknown) => alert("Erreur de chargement des capitales : " + errMsg(err)));
    return;
  }
  // Seas mode: the oceans, seas and major gulfs from the marine-areas dataset,
  // narrowed to the mode's own shortlist when it has one (junior).
  if (mode.kind === "sea") {
    loadSeas()
      .then((all) => {
        const feats = mode.seas ? all.filter((f) => mode.seas?.has(f.properties.NAME ?? "")) : all;
        modeCache[key] = feats;
        cb(feats);
      })
      .catch((err: unknown) => alert("Erreur de chargement des mers : " + errMsg(err)));
    return;
  }
  // Rivers mode: the curated courses for France or for one continent, narrowed to
  // the mode's own shortlist when it has one (junior).
  if (mode.kind === "river") {
    loadRivers(mode.rivers ?? "france")
      .then((all) => {
        const sub = mode.riverSubset;
        const feats = sub ? all.filter((f) => sub.has(f.properties.NAME ?? "")) : all;
        modeCache[key] = feats;
        cb(feats);
      })
      .catch((err: unknown) => alert("Erreur de chargement des fleuves : " + errMsg(err)));
    return;
  }
  // Flags mode: the continent's sovereign countries that have a flag (ISO code).
  if (mode.kind === "flag") {
    const feats = (ctx.allFeatures ?? []).filter(
      (f) => f.properties.CONTINENT === mode.continent && isSovereign(f) && flagCode(f),
    );
    modeCache[key] = feats;
    return cb(feats);
  }
  fetch(mode.url as string)
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, Zone["properties"]>>;
    })
    .then((geo) => {
      const feats = (mode.filter ? geo.features.filter(mode.filter) : geo.features) as Zone[];
      modeCache[key] = feats;
      cb(feats);
    })
    .catch((err: unknown) => alert("Erreur de chargement des données : " + errMsg(err)));
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
