// The six playable continents, plus the sovereignty test used to pick quiz
// targets. Deliberately a leaf module: modes.ts builds on it (one mode per
// continent), so it must not import back from there. The label helper that needs
// both lives in modes.ts as `continentLabel`.
import type { Zone } from "../core/types.ts";

export interface Continent {
  key: string;
  label: string;
}

export const CONTINENTS: Continent[] = [
  { key: "Europe", label: "Europe" },
  { key: "Asia", label: "Asie" },
  { key: "Africa", label: "Afrique" },
  { key: "North America", label: "Amérique du Nord" },
  { key: "South America", label: "Amérique du Sud" },
  { key: "Oceania", label: "Océanie" },
];

// A feature is a sovereign state when it is its own sovereign (dependencies have a
// different SOVEREIGNT, e.g. Anguilla → United Kingdom). Non-sovereign territories are
// kept as greyed, non-clickable context but are never quiz targets.
export const isSovereign = (f: Zone): boolean => f.properties.SOVEREIGNT === f.properties.ADMIN;
