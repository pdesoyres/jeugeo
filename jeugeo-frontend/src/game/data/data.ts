// Loads the world-country data once at startup.
import { DATA_URL } from "../core/constants.ts";
import { CONTINENTS } from "./continents.ts";
import { ctx } from "../core/context.ts";
import type { Zone } from "../core/types.ts";

/**
 * Fetch the Natural Earth countries and keep the six playable continents.
 * Resolves once the map data is ready.
 */
export async function loadWorldData(): Promise<void> {
  const r = await fetch(DATA_URL);
  if (!r.ok) throw new Error(String(r.status));
  const geo = (await r.json()) as GeoJSON.FeatureCollection<GeoJSON.Geometry, Zone["properties"]>;
  ctx.allFeatures = (geo.features as Zone[]).filter((f) =>
    CONTINENTS.some((c) => c.key === f.properties.CONTINENT),
  );
}
