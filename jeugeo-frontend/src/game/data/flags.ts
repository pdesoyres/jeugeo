// Country flags for the "flags" modes. Each world-country feature maps to a
// flagcdn.com PNG via its ISO 3166-1 alpha-2 code. ISO_A2_EH is preferred over
// ISO_A2 because Natural Earth leaves several sovereign states as "-99" in
// ISO_A2 (France, Norway, Kosovo…) but fills them in the "EH" variant. Countries
// with no valid code (partially recognised states like Somaliland or Northern
// Cyprus) have no flag and are therefore never quizzed.
import { FLAG_BASE } from "../core/constants.ts";
import type { Zone } from "../core/types.ts";

/** The lowercase ISO alpha-2 code usable as a flag key, or undefined if none. */
export function flagCode(f: Zone): string | undefined {
  const c = f.properties.ISO_A2_EH || f.properties.ISO_A2;
  return c && c.length === 2 ? c.toLowerCase() : undefined;
}

/** The flag image URL for a country feature, or undefined if it has no code. */
export function flagUrlFor(f: Zone): string | undefined {
  const code = flagCode(f);
  return code ? `${FLAG_BASE}${code}.png` : undefined;
}
