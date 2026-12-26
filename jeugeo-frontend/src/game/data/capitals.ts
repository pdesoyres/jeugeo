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

/**
 * The capital asked for a country that Natural Earth gives several of, by the
 * point's English `NAME`. The dataset marks every seat of a split capital (and a
 * few historic or disputed ones) as "Admin-0 capital", in no useful order, so
 * without this the game asked for La Haye, Kyoto or Laâyoune. The pick is the
 * capital a French atlas names — the one a player expects to be asked.
 * A name that no longer matches anything falls back to the first point found.
 */
const PREFERRED: Record<string, string> = {
  BEN: "Porto-Novo",
  BOL: "Sucre",
  CHL: "Santiago",
  CIV: "Yamoussoukro",
  ISR: "Tel Aviv", // Jerusalem's status is disputed; Tel Aviv is where the embassies sit
  JPN: "Tokyo",
  LKA: "Sri Jayawardenepura Kotte",
  MAR: "Rabat",
  MMR: "Naypyidaw",
  MYS: "Kuala Lumpur",
  NGA: "Abuja",
  NLD: "Amsterdam",
  PHL: "Manila",
  SWZ: "Mbabane",
  TZA: "Dodoma",
  ZAF: "Pretoria",
};

/**
 * French names the dataset has fallen behind on (a capital renamed, or moved
 * within a few kilometres), or spells in a way nobody would recognise.
 */
const RENAMED: Record<string, string> = {
  KAZ: "Astana", // Noursoultan from 2019 to 2022
  LKA: "Sri Jayawardenapura Kotte", // the dataset truncates it
  PLW: "Ngerulmud", // the seat of government since 2006, in Melekeok state
};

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
      const preferred = new Set<string>(); // codes already holding their PREFERRED point
      for (const f of geo.features) {
        const p = f.properties;
        if (!p.FEATURECLA || !p.FEATURECLA.includes("Admin-0 capital")) continue;
        const code = p.ADM0_A3;
        if (!code || preferred.has(code)) continue;
        const isPreferred = PREFERRED[code] === p.NAME;
        // First point wins, unless the preferred one turns up later.
        if (idx[code] && !isPreferred) continue;
        const [lon, lat] = f.geometry.coordinates;
        if (lon === undefined || lat === undefined) continue;
        idx[code] = { name: RENAMED[code] || p.NAME_FR || p.NAME || "", lat, lon };
        if (isPreferred) preferred.add(code);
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
