// Loads the world-country data once at startup and seeds the player list.
import { DATA_URL } from "./constants.ts";
import { CONTINENTS } from "./continents.ts";
import { ctx } from "./context.ts";
import { renderPlayerChip } from "./hud.ts";
import { ensurePlayer } from "./store.ts";
import type { Zone } from "./types.ts";

/**
 * Fetch the Natural Earth countries, keep the six playable continents, and make
 * sure a current player exists. Resolves once the game is ready to route.
 */
export async function loadWorldData(): Promise<void> {
  const r = await fetch(DATA_URL);
  if (!r.ok) throw new Error(String(r.status));
  const geo = (await r.json()) as GeoJSON.FeatureCollection<GeoJSON.Geometry, Zone["properties"]>;
  ctx.allFeatures = (geo.features as Zone[]).filter((f) =>
    CONTINENTS.some((c) => c.key === f.properties.CONTINENT),
  );
  ensurePlayer();
  renderPlayerChip();
}
