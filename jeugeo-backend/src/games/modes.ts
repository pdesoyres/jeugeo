// Which modes exist, and how big a game on one can be.
//
// The catalogue itself is the frontend's (jeugeo-frontend/src/game/data/modes.ts):
// what a mode plays, how it is framed and what it is called are none of the API's
// business, and the leaderboard needs nothing but the key convention — a group is a
// prefix. What *is* the API's business is the little of it a reported game claims,
// because a game is scored in the browser and posted here, and those rows are what
// `/leaderboard` and `/records` rank across every profile. A key naming no mode is a
// row no filter can show yet every cross-mode ranking counts; a hundred zones claimed
// on a thirteen-zone mode is a score no honest game can reach and no other player can
// ever beat.
//
// So this holds the catalogue's spine and nothing else: the keys, and how many zones
// each of them asks. **A mode added to `data/modes.ts` has to be added here too**, or
// the games played on it cannot be saved.

/**
 * The most a single zone can be worth — `BASE_POINTS`, which both scoring formulas
 * cap at: a click is worth 1000 answered instantly and unerringly (`computePoints`,
 * halving per wrong try, floor 200), a placement 1000 at the bullseye
 * (`computePlaceScore`, fading with distance and time). See game/lib/geo.ts.
 */
export const MAX_ZONE_POINTS = 1000;

/**
 * Zones per mode, as the catalogue counts them today (`MODES[key].count`, and the
 * `CAPITAL_COUNTS` / `FLAG_COUNTS` / `RIVER_COUNTS` tables behind it). Several of
 * those lists are read off data fetched at play time rather than shipped, so these
 * are what the catalogue expects to get, not what it is guaranteed to get — which is
 * what the margin below is for.
 */
const MODE_ZONES: Record<string, number> = {
  // The sovereign states of a continent, counted off the world data once it has
  // loaded, so the catalogue declares no count for them at all. The figures here are
  // the states that also have a known capital or flag; a country mode can only go
  // past them by a state the other two datasets happen to miss.
  "pays/europe": 45,
  "pays/asie": 47,
  "pays/afrique": 54,
  "pays/amerique-nord": 23,
  "pays/amerique-sud": 12,
  "pays/oceanie": 14,

  "capitales/europe": 45,
  "capitales/asie": 47,
  "capitales/afrique": 54,
  "capitales/amerique-nord": 23,
  "capitales/amerique-sud": 12,
  "capitales/oceanie": 13,

  "drapeaux/europe": 45,
  "drapeaux/asie": 47,
  "drapeaux/afrique": 53,
  "drapeaux/amerique-nord": 23,
  "drapeaux/amerique-sud": 12,
  "drapeaux/oceanie": 14,

  "frontieres/france-regions": 13,
  "frontieres/france-departements": 96,
  "frontieres/etats-unis": 50,

  // The city lists ship with the frontend, so these two are exact.
  "villes/france-junior": 16,
  "villes/france": 42,

  "mers/monde-junior": 20,
  "mers/monde": 76,

  "fleuves/france-junior": 14,
  "fleuves/france": 33,
  "fleuves/europe": 27,
  "fleuves/asie": 30,
  "fleuves/afrique": 23,
  "fleuves/amerique-nord": 24,
  "fleuves/amerique-sud": 20,
  "fleuves/oceanie": 12,
};

/**
 * How far above its count a mode may still be played. The lists come from data that
 * lives elsewhere and moves on its own — a state recognised, a département split, a
 * marine area redrawn — and a game refused is a game lost, so half again is the price
 * of never refusing an honest one. It still keeps a reported score in the order of
 * magnitude of the mode it was played on, which is all the leaderboard needs of it.
 */
const ZONE_MARGIN = 1.5;

/**
 * The most zones a game reported on this mode may have played, `null` when no such
 * mode exists — which is the same answer as "this game cannot be saved".
 *
 * The key comes from the wire, so the lookup is an **own-property** one and the
 * answer has to *be a number* before it is used. `MODE_ZONES` is an object literal
 * and therefore inherits `Object.prototype`: `"constructor"`, `"toString"`,
 * `"__proto__"` and the rest of it would otherwise answer with a function, whose
 * ceiling computes to `NaN` — and `NaN` is neither `null` nor greater than anything,
 * so it would pass for a mode *and* defeat the ceiling it is checked against.
 */
export function maxZones(mode: string): number | null {
  const zones = Object.hasOwn(MODE_ZONES, mode) ? MODE_ZONES[mode] : undefined;
  return typeof zones === "number" ? Math.ceil(zones * ZONE_MARGIN) : null;
}

/** The most any mode can ask, whichever it is: what bounds a payload before it is read. */
export const MAX_ZONES = Math.ceil(Math.max(...Object.values(MODE_ZONES)) * ZONE_MARGIN);
