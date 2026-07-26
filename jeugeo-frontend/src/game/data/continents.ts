// The six playable continents, plus the sovereignty test used to pick quiz
// targets. Deliberately a leaf module: modes.ts builds on it (one mode per
// continent, in four groups), so it must not import back from there. What a mode
// key reads as is modes.ts's business — see `modeLabel`.
import type { Zone } from "../core/types.ts";

export interface Continent {
  /** As Natural Earth spells it — the value read off `CONTINENT` on every feature. */
  key: string;
  /** As a mode key spells it: the leaf of `pays/europe`, and so part of every URL. */
  slug: string;
  label: string;
}

export const CONTINENTS: Continent[] = [
  { key: "Europe", slug: "europe", label: "Europe" },
  { key: "Asia", slug: "asie", label: "Asie" },
  { key: "Africa", slug: "afrique", label: "Afrique" },
  { key: "North America", slug: "amerique-nord", label: "Amérique du Nord" },
  { key: "South America", slug: "amerique-sud", label: "Amérique du Sud" },
  { key: "Oceania", slug: "oceanie", label: "Océanie" },
];

// A feature is a sovereign state when it is its own sovereign (dependencies have a
// different SOVEREIGNT, e.g. Anguilla → United Kingdom). Non-sovereign territories are
// kept as greyed, non-clickable context but are never quiz targets.
export const isSovereign = (f: Zone): boolean => f.properties.SOVEREIGNT === f.properties.ADMIN;
