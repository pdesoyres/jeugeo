// Oceans and seas for the "Mers & océans" mode. The Natural Earth marine-areas
// dataset is fetched once and normalised into plain zones (NAME / NAME_FR) so the
// rest of the game treats them exactly like countries.
import { MARINE_URL } from "../core/constants.ts";
import type { Zone } from "../core/types.ts";

// Marine-areas properties we read (a tiny slice of a very wide schema).
interface MarineProps {
  [key: string]: string | number | null | undefined;
  featurecla?: string;
  name?: string;
  name_fr?: string;
  scalerank?: number;
}

// Natural Earth splits these two oceans in half; the halves share a French name,
// so they are merged into a single zone (one shape, one right answer).
const MERGED: Record<string, string[]> = {
  "Atlantic Ocean": ["North Atlantic Ocean", "South Atlantic Ocean"],
  "Pacific Ocean": ["North Pacific Ocean", "South Pacific Ocean"],
};

/**
 * Broken entries in the source, dropped rather than quizzed:
 * - "Inner Sea", the Seto Inland Sea (Japan), carries a French name copied from
 *   the Scottish "Inner Seas".
 * - "Scotia Sea" is an 8-point sliver of 1.2° × 0.2° — some 60 km across, where
 *   the real Scotia Sea is closer to 900 000 km². Same at 1:10m, so it is a
 *   defect and not a matter of scale. On the map it is a speck. Dropping it lets
 *   the neighbour it sits in answer for the area instead.
 */
const EXCLUDED = new Set(["Inner Sea", "Scotia Sea"]);

/**
 * Gulfs, bays and straits quizzed alongside the oceans and seas. The bar is about
 * 0.2 M km² — the size of the smallest seas already in the game — so the map has
 * no gaping hole left between two clickable zones. Smaller ones are folded into a
 * neighbour instead (see ABSORBED): they would drag the quiz into trivia.
 *
 * The last two are under the bar and kept anyway, as landmarks everyone knows.
 * Gibraltar is barely 68 km across — a couple of pixels on a world map — so it is
 * served by the magnetised marker the engine already uses for micro-zones.
 */
const EXTRA = new Set([
  "Bay of Bengal",
  "Gulf of Mexico",
  "Mozambique Channel",
  "Great Australian Bight",
  "Hudson Bay",
  "Davis Strait",
  "Gulf of Guinea",
  "The North Western Passages",
  "Baffin Bay",
  "Gulf of Alaska",
  "Gulf of Thailand",
  "Gulf of Carpentaria",
  "Gulf of Aden",
  "Persian Gulf",
  "Gulf of Saint Lawrence",
  "Bay of Biscay",
  "English Channel", // 0.10 M km² — the Channel
  "Strait of Gibraltar", // 0.002 M km² — shown as a marker, too small to hit
]);

/**
 * Gulfs, bays and straits below the bar above, folded into the neighbouring zone
 * instead of being quizzed. They are too small and too specialised to make good
 * questions, but leaving them out punched holes in the water that a player would
 * still be tempted to click. Merged in, they simply become part of the sea next
 * door: same fill, no border of their own, and a click there answers for it.
 *
 * Each was assigned to whichever playable zone its outline runs closest to.
 * Maps a 1:50m `name` to the `name` of the zone that swallows it.
 */
const ABSORBED: Record<string, string> = {
  "Gulf of Kutch": "Arabian Sea", // Golfe de Kutch → mer d'Arabie
  "Gulf of Oman": "Arabian Sea", // Golfe d'Oman → mer d'Arabie
  "Chesapeake Bay": "Atlantic Ocean", // baie de Chesapeake → océan Atlantique
  "Golfo San Jorge": "Atlantic Ocean", // Golfe San Jorge → océan Atlantique
  "Gulf of Maine": "Atlantic Ocean", // golfe du Maine → océan Atlantique
  "Río de la Plata": "Atlantic Ocean", // Río de la Plata → océan Atlantique
  "Melville Bay": "Baffin Bay", // baie de Melville → mer de Baffin
  "Gulf of Bothnia": "Baltic Sea", // golfe de Botnie → mer Baltique
  "Gulf of Finland": "Baltic Sea", // golfe de Finlande → mer Baltique
  "Amundsen Gulf": "Beaufort Sea", // Golfe d'Amundsen → mer de Beaufort
  "Bristol Bay": "Bering Sea", // baie de Bristol → mer de Béring
  "Gulf of Honduras": "Caribbean Sea", // Golfe du Honduras → mer des Caraïbes
  "Makassar Strait": "Celebes Sea", // détroit de Macassar → mer de Célèbes
  "Cook Inlet": "Gulf of Alaska", // Golfe de Cook → Golfe d'Alaska
  "Bahía de Campeche": "Gulf of Mexico", // baie de Campêche → golfe du Mexique
  "Straits of Florida": "Gulf of Mexico", // détroit de Floride → golfe du Mexique
  "Bay of Fundy": "Gulf of Saint Lawrence", // baie de Fundy → golfe du Saint-Laurent
  "Hudson Strait": "Hudson Bay", // détroit d'Hudson → baie d'Hudson
  "James Bay": "Hudson Bay", // baie James → baie d'Hudson
  "Bristol Channel": "Irish Sea", // canal de Bristol → mer d'Irlande
  "Ungava Bay": "Labrador Sea", // baie d'Ungava → mer du Labrador
  "Gulf of Mannar": "Laccadive Sea", // golfe de Mannar → mer des Laquedives
  "Golfe du Lion": "Mediterranean Sea", // Golfe du Lion → mer Méditerranée
  "Bay of Plenty": "Pacific Ocean", // baie de l'Abondance → océan Pacifique
  "Golfo de California": "Pacific Ocean", // golfe de Californie → océan Pacifique
  "Golfo de Panamá": "Pacific Ocean", // Golfe de Panama → océan Pacifique
  "Luzon Strait": "Philippine Sea", // détroit de Luçon → mer des Philippines
  "Shelikhova Gulf": "Sea of Okhotsk", // Golfe de Chelikhov → mer d'Okhotsk
  "Gulf of Tonkin": "South China Sea", // Golfe du Tonkin → mer de Chine méridionale
  "Strait of Malacca": "South China Sea", // détroit de Malacca → mer de Chine méridionale
  "Strait of Singapore": "South China Sea", // détroit de Singapour → mer de Chine méridionale
  "Taiwan Strait": "South China Sea", // détroit de Taïwan → mer de Chine méridionale
  "Drake Passage": "SOUTHERN OCEAN", // passage de Drake → océan Austral
  "Viscount Melville Sound": "The North Western Passages", // détroit du Vicomte Melville → passage du Nord-Ouest
  "Korea Strait": "Yellow Sea", // détroit de Corée → mer Jaune
};

/**
 * Water bodies the 1:50m dataset simply does not have — gaps in the source, not
 * choices. Diffing it against the 1:10m edition turns up exactly three entities
 * of 0.2 M km² or more that it is missing; two of them leave a visible hole and
 * are patched in here. (The third, the Antarctic Davis Sea, is left out: the
 * Southern Ocean already covers its water, so it opens no hole.)
 *
 * Each ring is lifted from the 1:10m edition and simplified — pulling that whole
 * file (1.7 MB) at runtime for two polygons would not be worth it. Flat
 * [lon, lat, …] pairs, closed rings.
 */
const MISSING_FROM_SOURCE: { name: string; nameFr: string; ring: number[] }[] = [
  {
    // Between the Laptev and the Chukchi. 0.6 M km² — bigger than several seas
    // the dataset does carry, and by far the largest hole it leaves.
    // 73 points, area held to within 0.3%.
    name: "East Siberian Sea",
    nameFr: "mer de Sibérie orientale",
    ring: [
      138.84, 76.25, 156.04, 77.47, 179.53, 71.44, 175.62, 69.89, 173.44, 69.95, 173.28, 69.82,
      170.49, 70.11, 170.5, 69.86, 170.17, 69.64, 168.36, 70.02, 167.79, 69.84, 168.29, 69.68,
      168.15, 69.58, 167.63, 69.74, 166.88, 69.5, 163.95, 69.74, 162.38, 69.65, 161.54, 69.38,
      161.57, 68.9, 160.86, 68.54, 161.34, 68.9, 161.04, 69.1, 160.91, 69.61, 159.83, 69.78, 159.73,
      69.87, 159.96, 70.42, 159.35, 70.79, 156.68, 71.09, 152.51, 70.83, 151.76, 70.98, 152.09,
      71.02, 151.58, 71.29, 150.97, 71.38, 150.1, 71.23, 150.67, 71.46, 148.92, 71.71, 150.02, 71.9,
      149.5, 72.16, 148.4, 72.31, 146.24, 72.29, 146.25, 72.44, 146.08, 72.47, 143.63, 72.68,
      143.41, 73.52, 142.43, 73.85, 141.08, 73.87, 140.38, 73.48, 139.72, 73.43, 140.43, 73.92,
      141.01, 74, 141.1, 74.17, 140.19, 74.23, 139.31, 74.68, 139.61, 74.95, 140.27, 74.85, 141.99,
      74.99, 142.47, 74.82, 143.13, 74.97, 142.2, 75.39, 142.09, 75.66, 142.55, 75.72, 142.94,
      75.71, 142.73, 75.34, 143.4, 75.08, 144.41, 75.1, 144.88, 75.27, 144.8, 75.42, 145.36, 75.53,
      141.49, 76.14, 140.99, 75.96, 140.94, 75.7, 140.66, 75.63, 138.84, 76.25,
    ],
  },
  {
    // North-east of Hudson Bay. 0.20 M km², right at the threshold used for the
    // gulfs and bays above. 86 points, area held to within 0.5%.
    name: "Foxe Basin",
    nameFr: "bassin de Foxe",
    ring: [
      -85.7, 65.88, -86.04, 66.02, -86, 66.19, -86.69, 66.36, -86.74, 66.51, -85.6, 66.57, -84.63,
      66.21, -83.87, 66.21, -84.22, 66.68, -84.74, 66.93, -85.11, 66.91, -84.54, 66.97, -83.41,
      66.37, -81.47, 67.07, -81.29, 67.5, -82.06, 67.93, -82.01, 68.19, -82.22, 68.15, -82.55,
      68.45, -81.28, 68.66, -81.38, 68.85, -81.96, 68.88, -81.32, 69.14, -82.23, 69.25, -82.31,
      69.41, -82.75, 69.49, -82.5, 69.53, -82.22, 69.84, -81.56, 69.94, -80.05, 69.51, -80.05,
      69.63, -79.55, 69.63, -79.36, 69.71, -79.59, 69.89, -78.78, 70.05, -78.93, 70.29, -79.41,
      70.4, -79.07, 70.6, -78.28, 70.23, -77.77, 70.24, -77.59, 69.85, -76.86, 69.78, -77.09, 69.64,
      -76.23, 69.66, -76.52, 69.52, -75.65, 69.21, -75.95, 69.03, -76.56, 69.01, -76.59, 68.7,
      -74.72, 69.05, -74.95, 68.96, -74.74, 68.91, -74.89, 68.81, -74.27, 68.54, -73.99, 68.55,
      -74.12, 68.7, -73.82, 68.69, -73.82, 68.36, -73.28, 68.36, -72.22, 67.25, -72.79, 67.03,
      -73.03, 66.73, -74.42, 66.17, -73.55, 65.49, -75.8, 65.3, -75.36, 65.01, -75.45, 64.84,
      -75.59, 64.9, -75.52, 65.06, -75.83, 65.23, -77.33, 65.45, -77.46, 65.36, -77.36, 65.2,
      -78.06, 64.98, -78.17, 64.61, -80.28, 63.76, -80.83, 64.09, -81.89, 64.02, -81.68, 64.21,
      -82.05, 64.64, -84.5, 65.46, -84.89, 65.25, -85.24, 65.51, -85.11, 65.62, -85.18, 65.75,
      -85.7, 65.88,
    ],
  },
];

/** The patched-in zones, built from their flat rings. */
function missingZones(): Zone[] {
  return MISSING_FROM_SOURCE.map(({ name, nameFr, ring }) => {
    const coords: GeoJSON.Position[] = [];
    for (let i = 0; i < ring.length; i += 2) coords.push([ring[i]!, ring[i + 1]!]);
    return {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [coords] },
      properties: { NAME: name, NAME_FR: nameFr, MARINE: "sea" },
    } satisfies Zone;
  });
}

/**
 * The junior mode's zones: the five oceans plus the water bodies a French player
 * meets long before the rest — the ones named in school, on the news or on a
 * holiday map. Everything here is big enough to click without hunting, and no
 * two are easy to confuse with each other.
 *
 * Names are the normalised `NAME`, so the two split oceans appear merged.
 */
export const JUNIOR_SEAS: ReadonlySet<string> = new Set([
  "Atlantic Ocean",
  "Pacific Ocean",
  "INDIAN OCEAN",
  "Arctic Ocean",
  "SOUTHERN OCEAN",
  "Mediterranean Sea",
  "North Sea",
  "Baltic Sea",
  "Black Sea",
  "Red Sea",
  "Caribbean Sea",
  "Caspian Sea",
  "Arabian Sea",
  "Coral Sea",
  "Sea of Japan",
  "South China Sea",
  "Bering Sea",
  "English Channel",
  "Gulf of Mexico",
  "Bay of Biscay",
]);

let cache: Zone[] | null = null;
let loading: Promise<Zone[]> | null = null;

/** Fetch + normalise the playable water zones once; later calls resolve immediately. */
export function loadSeas(): Promise<Zone[]> {
  if (cache) return Promise.resolve(cache);
  if (loading) return loading;
  loading = fetch(MARINE_URL)
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, MarineProps>>;
    })
    .then((geo) => {
      const kept = geo.features.filter((f) => {
        const name = f.properties.name ?? "";
        if (EXCLUDED.has(name)) return false;
        const cla = f.properties.featurecla ?? "";
        return cla === "ocean" || cla === "sea" || EXTRA.has(name) || name in ABSORBED;
      });
      cache = normalise(kept);
      return cache;
    });
  return loading;
}

/**
 * Every water zone, playable or not — empty until `loadSeas()` has resolved.
 * The junior mode quizzes a shortlist but still draws the rest of the water as
 * context, and the drawing pass is synchronous, hence this accessor.
 */
export function loadedSeas(): Zone[] {
  return cache ?? [];
}

// Turn marine features into game zones: merge the split oceans into one
// MultiPolygon each, and expose the names under the keys the game already reads.
function normalise(feats: GeoJSON.Feature<GeoJSON.Geometry, MarineProps>[]): Zone[] {
  const byName = new Map(feats.map((f) => [f.properties.name ?? "", f]));
  const merged = new Set(Object.values(MERGED).flat());
  const out: Zone[] = [];

  // Oceans first, so the seas and gulfs carved out of them are drawn on top.
  for (const [name, halves] of Object.entries(MERGED)) {
    const parts = halves.map((h) => byName.get(h)).filter((f) => f !== undefined);
    const first = parts[0];
    if (!first) continue;
    out.push(zone(first, name, first.properties.name_fr ?? name, polygons(parts)));
  }
  for (const f of feats) {
    const name = f.properties.name ?? "";
    if (merged.has(name)) continue;
    if (name in ABSORBED) continue; // folded into its neighbour further down
    out.push(zone(f, name, f.properties.name_fr ?? name, f.geometry));
  }
  out.push(...missingZones()); // what the source is missing

  // Fold each absorbed gulf into its neighbour, as extra polygons on that zone.
  const byZone = new Map(out.map((z) => [z.properties.NAME ?? "", z]));
  for (const f of feats) {
    const host = byZone.get(ABSORBED[f.properties.name ?? ""] ?? "");
    if (host) host.geometry = polygons([{ geometry: host.geometry }, f]);
  }
  return out;
}

function zone(
  src: GeoJSON.Feature<GeoJSON.Geometry, MarineProps>,
  name: string,
  nameFr: string,
  geometry: GeoJSON.Geometry,
): Zone {
  return {
    type: "Feature",
    geometry,
    properties: {
      NAME: name,
      NAME_FR: nameFr,
      MARINE: src.properties.featurecla ?? "",
    },
  };
}

// Flatten several (Multi)Polygons into one MultiPolygon.
function polygons(feats: { geometry: GeoJSON.Geometry }[]): GeoJSON.Geometry {
  const coords: GeoJSON.Position[][][] = [];
  for (const f of feats) {
    if (f.geometry.type === "Polygon") coords.push(f.geometry.coordinates);
    else if (f.geometry.type === "MultiPolygon") coords.push(...f.geometry.coordinates);
  }
  return { type: "MultiPolygon", coordinates: coords };
}
