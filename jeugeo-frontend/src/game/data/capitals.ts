// Capital cities for the "capitals" modes. The Natural Earth populated-places
// dataset is fetched once and its "Admin-0 capital" points are indexed by
// country code (ADM0_A3), so any world-country feature can be mapped to its
// capital's French name and coordinates.
import { CAPITALS_URL } from "../core/constants.ts";
import type { Capital, Zone } from "../core/types.ts";

// Populated-places properties we read (a tiny slice of a very wide schema).
interface PlaceProps {
  [key: string]: string | number | null | undefined;
  FEATURECLA?: string;
  NAME?: string;
  NAME_FR?: string;
  ADM0_A3?: string;
}

let capIndex: Record<string, Capital> | null = null;
let loading: Promise<void> | null = null;

/** Fetch + index the capitals once; subsequent calls resolve immediately. */
export function loadCapitals(): Promise<void> {
  if (capIndex) return Promise.resolve();
  if (loading) return loading;
  loading = fetch(CAPITALS_URL)
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.Point, PlaceProps>>;
    })
    .then((geo) => {
      const idx: Record<string, Capital> = {};
      for (const f of geo.features) {
        const p = f.properties;
        if (!p.FEATURECLA || !p.FEATURECLA.includes("Admin-0 capital")) continue;
        const code = p.ADM0_A3;
        if (!code || idx[code]) continue; // one capital per country (first "Admin-0 capital" wins)
        const [lon, lat] = f.geometry.coordinates;
        if (lon === undefined || lat === undefined) continue;
        idx[code] = { name: p.NAME_FR || p.NAME || "", lat, lon };
      }
      capIndex = idx;
    });
  return loading;
}

/** The capital of a world-country feature, once the capitals are loaded. */
export function capitalFor(f: Zone): Capital | undefined {
  if (!capIndex) return undefined;
  const code = f.properties.ADM0_A3 || f.properties.ISO_A3;
  return code ? capIndex[code] : undefined;
}
