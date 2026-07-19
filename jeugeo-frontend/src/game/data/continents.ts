// The six playable continents, plus helpers to classify and label zones.
import { MODES } from "./modes.ts";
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

/** Human label for a continent key or a mode key. */
export function continentLabel(key: string): string {
  const cont = CONTINENTS.find((c) => c.key === key);
  return cont ? cont.label : MODES[key] ? MODES[key].label : key;
}
