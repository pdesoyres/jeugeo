// Game modes beyond the six continents: French regions, departments and cities,
// US states, and the per-continent capitals and flags modes. Their data is
// lazy-loaded and cached on first use.
import { capitalFor, loadCapitals } from "./capitals.ts";
import { CITIES_JUNIOR, CITIES_NORMAL } from "./cities.ts";
import { FR_BBOX, FR_URL, US_BBOX, US_STATES_URL } from "../core/constants.ts";
import { ctx } from "../core/context.ts";
import { isSovereign } from "./continents.ts";
import { flagCode } from "./flags.ts";
import type { Mode, Zone } from "../core/types.ts";

// One "capitals" mode per continent: click the country whose capital is asked.
// Same click-the-shape map as the country modes (framing reused via `continent`),
// but the prompt names a capital and countries are labelled throughout. `count`
// is the number of quizzable countries (sovereign states with a known capital).
const CAPITAL_MODES: Record<string, Mode> = Object.fromEntries(
  (
    [
      ["Europe", "Europe", 45],
      ["Asia", "Asie", 47],
      ["Africa", "Afrique", 54],
      ["North America", "Amérique du Nord", 23],
      ["South America", "Amérique du Sud", 12],
      ["Oceania", "Océanie", 13],
    ] as [string, string, number][]
  ).map(([continent, label, count]) => [
    "cap-" + continent,
    { label: "Capitales — " + label, group: "Capitales", kind: "capital", continent, count },
  ]),
);

// One "flags" mode per continent: click the country whose flag is shown. Same
// click-the-shape map as the country modes (framing reused via `continent`), but
// the prompt shows a flag image and countries are labelled on hover. `count` is
// the number of quizzable countries (sovereign states with a known ISO flag code).
const FLAG_MODES: Record<string, Mode> = Object.fromEntries(
  (
    [
      ["Europe", "Europe", 45],
      ["Asia", "Asie", 47],
      ["Africa", "Afrique", 53],
      ["North America", "Amérique du Nord", 23],
      ["South America", "Amérique du Sud", 12],
      ["Oceania", "Océanie", 14],
    ] as [string, string, number][]
  ).map(([continent, label, count]) => [
    "flag-" + continent,
    { label: "Drapeaux — " + label, group: "Drapeaux", kind: "flag", continent, count },
  ]),
);

export const MODES: Record<string, Mode> = {
  ...CAPITAL_MODES,
  ...FLAG_MODES,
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
