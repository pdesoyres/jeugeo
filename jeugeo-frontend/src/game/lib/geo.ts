// Pure geographic + scoring helpers (no DOM). d3 is used only for centroids.
import { geoCentroid, type GeoPath, type GeoProjection } from "d3";
import { BASE_POINTS } from "../core/constants.ts";
import type { BBox, Zone } from "../core/types.ts";

// MultiPoint of the box corners + edge midpoints. (A Polygon would be read as a
// spherical region with winding ambiguity and blow up the fit; points are unambiguous.)
export function bboxPoints([[w, s], [e, n]]: BBox): GeoJSON.MultiPoint {
  const mx = (w + e) / 2;
  return {
    type: "MultiPoint",
    coordinates: [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [mx, s],
      [mx, n],
    ],
  };
}

export function inBox([lo, la]: [number, number], [[w, s], [e, n]]: BBox): boolean {
  return lo >= w && lo <= e && la >= s && la <= n;
}

// Screen position to anchor a country label: centroid of the *rendered* (clipped) shape,
// so overseas territories don't drag it off (e.g. France). Falls back to the geographic centroid.
export function centroidPx(
  f: Zone,
  pathGen: GeoPath,
  proj: GeoProjection,
): [number, number] | null {
  const c = pathGen.centroid(f);
  if (c && !isNaN(c[0])) return [c[0], c[1]];
  const g = proj(geoCentroid(f));
  return g && !isNaN(g[0]) ? [g[0], g[1]] : null;
}

// Great-circle distance (km) between two lat/lon points.
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371,
    toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad,
    dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Round score: precision (squared, so near-misses still pay) × a speed multiplier.
// Capped at BASE_POINTS so place modes stay comparable to the click modes (% of max).
export function computePlaceScore(distKm: number, elapsedMs: number, dmax: number): number {
  const dFactor = Math.max(0, 1 - distKm / dmax); // 1 at the bullseye → 0 at dmax
  const sec = elapsedMs / 1000;
  const speedMult = Math.max(0.6, 1 - Math.max(0, sec - 2) * 0.04); // -4%/s after 2s, floor 0.6
  return Math.round(BASE_POINTS * dFactor * dFactor * speedMult);
}

// Click-the-shape score: speed bonus, halved per wrong attempt.
export function computePoints(attempts: number, elapsedMs: number): number {
  const speed = Math.max(200, BASE_POINTS - Math.floor(elapsedMs / 1000) * 50); // -50 pts/s, floor 200
  return Math.round(speed * Math.pow(0.5, attempts));
}

export function fmtDist(km: number): string {
  return km < 1 ? "< 1 km" : Math.round(km) + " km";
}

/** In-place Fisher–Yates shuffle. */
export function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}
