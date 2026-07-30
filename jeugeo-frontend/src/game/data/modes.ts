// What there is to play, and how it is named.
//
// Every mode key is hierarchical — `<groupe>/<mode>`. The group says *what is
// asked* (pays, capitales, fleuves…), the leaf says *where* and *how hard*
// (a continent, `france`, a `-junior` shortlist). That key is the whole model:
// it is the URL (`/play/capitales/europe`), the value stored in `games.mode`,
// and what stats and leaderboard filter on. **A key with no slash is a group**,
// and stands for every mode under it — which is what makes `/stats/capitales`
// and `/play/capitales` mean something.
//
// The labels follow one rule: a group is named by what it asks, and a leaf by
// whatever tells it apart from its siblings — so `modeLabel()` can join the two
// with an em dash and always read as a sentence ("Fleuves & rivières — France —
// Facile", "Mers & océans — Facile").
//
// Data is lazy-loaded and cached on first use.
import { capitalFor, loadCapitals } from "./capitals.ts";
import { CITIES_JUNIOR, CITIES_NORMAL } from "./cities.ts";
import { FR_BBOX, FR_URL, US_BBOX, US_STATES_URL, WORLD_BBOX } from "../core/constants.ts";
import { ctx } from "../core/context.ts";
import { CONTINENTS, isSovereign } from "./continents.ts";
import { flagCode } from "./flags.ts";
import { JUNIOR_SEAS, loadSeas } from "./seas.ts";
import { JUNIOR_RIVERS, loadRivers } from "./rivers.ts";
import type { Mode, ModeGroup, Zone } from "../core/types.ts";

/**
 * The groups, in the order the menu draws their cards. Each one is a card, a
 * section of the mode dropdown, and a URL of its own (`/play/pays`,
 * `/stats/pays`).
 */
export const MODE_GROUPS: ModeGroup[] = [
  {
    key: "pays",
    label: "Pays",
    icon: "globe",
    hint: "Cliquez sur le pays",
    unit: "pays",
  },
  {
    key: "capitales",
    label: "Capitales",
    icon: "bank",
    hint: "Cliquez sur le pays de la capitale",
    unit: "capitales",
  },
  {
    key: "drapeaux",
    label: "Drapeaux",
    icon: "flag",
    hint: "Cliquez sur le pays du drapeau",
    unit: "drapeaux",
  },
  {
    key: "frontieres",
    label: "Frontières",
    icon: "puzzle",
    hint: "Cliquez sur la zone",
    unit: "zones",
  },
  {
    key: "villes",
    label: "Villes",
    icon: "pin",
    hint: "Placez la ville sur la carte",
    unit: "villes",
  },
  {
    key: "mers",
    label: "Mers & océans",
    icon: "waves",
    hint: "Cliquez sur l'étendue d'eau",
    unit: "mers et océans",
  },
  {
    key: "fleuves",
    label: "Fleuves & rivières",
    icon: "river",
    hint: "Cliquez sur le cours d'eau",
    unit: "cours d'eau",
  },
];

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

// One mode per continent, keyed `<group>/<continent slug>`. All of these reuse
// the click-the-shape map and the framing of the country modes (via `continent`);
// only what is asked differs — the country itself, its capital, its flag, or the
// rivers running through it.
function perContinent(
  group: string,
  kind: Mode["kind"],
  counts: Record<string, number> | null,
  extra: (key: string) => Partial<Mode> = () => ({}),
): Record<string, Mode> {
  return Object.fromEntries(
    CONTINENTS.map((c) => [
      `${group}/${c.slug}`,
      {
        label: c.label,
        kind,
        continent: c.key,
        ...(counts ? { count: counts[c.key] ?? 0 } : {}),
        ...extra(c.key),
      },
    ]),
  );
}

// Declaration order is display order, group by group, as MODE_GROUPS lists them.
export const MODES: Record<string, Mode> = {
  // The six continents: the countries themselves. They are the one family with no
  // `count` — their tally is read off the world data once it is loaded.
  ...perContinent("pays", "country", null),

  ...perContinent("capitales", "capital", CAPITAL_COUNTS),
  ...perContinent("drapeaux", "flag", FLAG_COUNTS),

  "frontieres/france-regions": {
    label: "Régions de France",
    unit: "régions",
    count: 13,
    bbox: FR_BBOX,
    cover: "France", // hide the country blob; the regions cover it
    url: FR_URL + "regions-version-simplifiee.geojson",
    name: (f) => f.properties.nom ?? "",
  },
  "frontieres/france-departements": {
    label: "Départements de France",
    unit: "départements",
    count: 96,
    bbox: FR_BBOX,
    cover: "France",
    url: FR_URL + "departements-version-simplifiee.geojson",
    name: (f) => `${f.properties.nom} (${f.properties.code})`,
    overlay: "frontieres/france-regions", // draw region borders on top to help
  },
  "frontieres/etats-unis": {
    label: "États des États-Unis",
    unit: "états",
    count: 50,
    bbox: US_BBOX,
    url: US_STATES_URL,
    cover: "United States of America",
    // Keep only the 50 states (drop DC, a Federal District, and other countries).
    filter: (f) =>
      f.properties.admin === "United States of America" && f.properties.type_en === "State",
    name: (f) => f.properties.name_fr || f.properties.name || "",
  },

  "villes/france-junior": {
    label: "Facile",
    unit: "villes faciles",
    kind: "place", // locate-by-click mode, not click-the-shape
    cities: CITIES_JUNIOR,
    dmax: 650, // forgiving: full points fade out over 650 km
    count: CITIES_JUNIOR.length,
    bbox: FR_BBOX,
  },
  "villes/france": {
    label: "Confirmé",
    kind: "place",
    cities: CITIES_NORMAL,
    dmax: 450, // demands real precision
    count: CITIES_NORMAL.length,
    bbox: FR_BBOX,
  },

  // Played on the familiar planisphere, and with no `cover`: here the land is the
  // reference the player reads the water from, so every country stays on the map.
  // Mercator would blow the polar seas up past any usable scale, hence
  // equirectangular. Bering, Chukchi and Ross straddle the ±180° cut and are
  // drawn as two halves at opposite edges — still one clickable shape each.
  "mers/monde-junior": {
    label: "Facile",
    unit: "mers et océans à connaître",
    kind: "sea",
    seas: JUNIOR_SEAS,
    count: JUNIOR_SEAS.size,
    bbox: WORLD_BBOX,
    proj: "equirectangular",
  },
  "mers/monde": {
    label: "Confirmé",
    unit: "mers, océans et golfes",
    kind: "sea",
    count: 76,
    bbox: WORLD_BBOX,
    proj: "equirectangular",
  },

  // The two France flavours. Both frame metropolitan France and draw the whole
  // river network; the junior one only quizzes the shortlist, and the rest of the
  // network stays on the map as context — the same treatment the junior seas mode
  // gives the water it leaves out.
  "fleuves/france-junior": {
    label: "France — Facile",
    unit: "fleuves à connaître",
    kind: "river",
    rivers: "france",
    riverSubset: JUNIOR_RIVERS,
    count: JUNIOR_RIVERS.size,
    bbox: FR_BBOX,
  },
  "fleuves/france": {
    label: "France",
    unit: "fleuves et rivières",
    kind: "river",
    rivers: "france",
    count: 33,
    bbox: FR_BBOX,
  },
  ...perContinent("fleuves", "river", RIVER_COUNTS, (key) => ({ rivers: key })),
};

/** The group a mode key belongs to — the key itself when it *is* a group. */
export function groupKeyOf(modeKey: string): string {
  return modeKey.split("/")[0] ?? modeKey;
}

/** The group a key names, if it names one at all. */
export function modeGroup(key: string): ModeGroup | undefined {
  return MODE_GROUPS.find((g) => g.key === groupKeyOf(key));
}

/** The keys of every mode in a group, in declaration order. */
export function modesInGroup(groupKey: string): string[] {
  return Object.keys(MODES).filter((k) => groupKeyOf(k) === groupKey);
}

/**
 * What a mode key reads as: "Capitales — Europe" for a mode, the group's own name
 * for a group, and the key itself for anything unknown (a game saved under a key
 * that has since gone away).
 */
export function modeLabel(key: string): string {
  if (key === "all") return "Tous les modes";
  const group = modeGroup(key);
  if (!group) return key;
  const mode = MODES[key];
  return mode ? `${group.label} — ${mode.label}` : group.label;
}

/**
 * How many zones a mode quizzes. The country modes have no fixed tally — theirs
 * is counted off the world data, once it is loaded.
 */
export function modeCount(key: string): number {
  const mode = MODES[key];
  if (!mode) return 0;
  if (mode.count !== undefined) return mode.count;
  return (ctx.allFeatures ?? []).filter(
    (f) => f.properties.CONTINENT === mode.continent && isSovereign(f),
  ).length;
}

/**
 * How a screen names what it has been narrowed to, at the end of a sentence —
 * "Aucune partie enregistrée pour ce groupe." Empty for "all", which narrows to
 * nothing at all.
 */
export function scopeOf(key: string): string {
  if (key === "all") return "";
  return key.includes("/") ? " pour ce mode" : " pour ce groupe";
}

/** The tile's sub-line: how much there is to find, and of what ("45 capitales"). */
export function modeTally(key: string): string {
  const unit = MODES[key]?.unit ?? modeGroup(key)?.unit ?? "zones";
  return `${modeCount(key)} ${unit}`;
}

/** The name accessor for a mode (or the default world-country accessor). */
export function nameFnFor(key: string): (f: Zone) => string {
  const mode = MODES[key];
  if (mode?.name) return mode.name;
  return (f) => f.properties.NAME_FR || f.properties.NAME || "";
}

// Fetched GeoJSON features per mode key, cached after first load.
export const modeCache: Record<string, Zone[]> = {};

// Resolve a mode's playable features. The country, capital and flag modes are
// already loaded (filtered out of the world data); France/US data is fetched once
// and cached. An unknown key has nothing to play — the caller shows the menu.
export function getModeFeatures(key: string, cb: (feats: Zone[]) => void): void {
  const mode = MODES[key];
  if (!mode) return cb([]);
  const cached = modeCache[key];
  if (cached) return cb(cached);
  // Country mode: the continent's sovereign states, straight out of the world data.
  if (mode.kind === "country") {
    const feats = (ctx.allFeatures ?? []).filter(
      (f) => f.properties.CONTINENT === mode.continent && isSovereign(f),
    );
    modeCache[key] = feats;
    return cb(feats);
  }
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
