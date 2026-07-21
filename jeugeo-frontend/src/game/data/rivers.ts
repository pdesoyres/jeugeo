// Rivers for the "Fleuves & rivières" modes. Unlike the other datasets these are
// not fetched from Natural Earth at runtime: the river files carry no French name
// at all, split one river across several differently-named segments, and only
// cover France at 1:10m — some 10 MB for the thirty-odd rivers actually quizzed.
// `scripts/build-rivers.mjs` does that curation once and commits the result, so
// what ships is two small modules, each pulled in only when its mode is played.
import type { RawRiver, Zone } from "../core/types.ts";

/**
 * The junior mode's rivers: the fleuves every French pupil is taught — the four
 * that drain the country plus the two that leave it — and the handful of
 * tributaries named just as often. All are long enough to trace at a glance, and
 * none of them runs alongside another closely enough to be mistaken for it.
 */
export const JUNIOR_RIVERS: ReadonlySet<string> = new Set([
  "la Seine",
  "la Loire",
  "la Garonne",
  "le Rhône",
  "le Rhin",
  "la Meuse",
  "la Marne",
  "la Saône",
  "la Dordogne",
  "l'Allier",
  "la Durance",
  "le Lot",
  "la Charente",
  "l'Adour",
]);

const cache: Record<string, Zone[]> = {};
const loading: Record<string, Promise<Zone[]>> = {};

/**
 * Load a river dataset once. `key` is "france" or a continent key; the world
 * module holds every continent and is filtered down here, so playing a second
 * continent costs nothing.
 */
export function loadRivers(key: string): Promise<Zone[]> {
  const cached = cache[key];
  if (cached) return Promise.resolve(cached);
  const inFlight = loading[key];
  if (inFlight) return inFlight;
  const p = (
    key === "france"
      ? import("./rivers-france.ts").then((m) => m.RIVERS_FRANCE)
      : import("./rivers-world.ts").then((m) => m.RIVERS_WORLD.filter((r) => r.continent === key))
  ).then((raw) => {
    const zones = raw.map(toZone);
    cache[key] = zones;
    return zones;
  });
  loading[key] = p;
  return p;
}

/**
 * Every river of a dataset, playable or not — empty until `loadRivers(key)` has
 * resolved. The junior mode quizzes a shortlist but still draws the rest of the
 * network as context, and the drawing pass is synchronous, hence this accessor.
 */
export function loadedRivers(key: string): Zone[] {
  return cache[key] ?? [];
}

/**
 * A river as a game zone. The name is already the French one and there is no
 * other spelling to carry, so NAME and NAME_FR hold the same string: NAME is what
 * the stored rounds key on, NAME_FR what the default name accessor reads.
 */
function toZone(r: RawRiver): Zone {
  return {
    type: "Feature",
    geometry: { type: "MultiLineString", coordinates: r.lines },
    properties: { NAME: r.name, NAME_FR: r.name, RIVER: "1" },
  };
}
