// Tunables, data-source URLs and framing boxes shared across the game.
import type { BBox, Inset } from "./types.ts";

export const BASE_POINTS = 1000; // points halve with each wrong attempt (1, ½, ¼, …)
export const DOT_R = 5; // on-screen radius (px) of micro-country markers
export const DOT_NEAR = 30; // proximity range within which the cursor magnetizes a dot
export const DOT_R_MAX = 12; // max radius a magnetized dot grows to
export const RIVER_NEAR = 34; // proximity range (px) within which the cursor magnetizes a river
export const RIVER_STEP = 6; // spacing (px) of the samples the river magnet searches
export const PAD = 12; // map fit padding
export const PAD_TOP = 64; // extra top room for the prompt bar

/** World countries (Natural Earth 1:50m). */
export const DATA_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";

/** France regions/departments (france-geojson), lazy-loaded per mode. */
export const FR_URL = "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/";
export const FR_BBOX: BBox = [
  [-5.4, 41.2],
  [9.8, 51.3],
]; // metropolitan France, incl. Corsica

/**
 * US states from Natural Earth admin-1 (same provider as the world countries):
 * correctly wound for d3, carries French names (name_fr) and a type_en that
 * isolates real states from the Federal District (DC).
 */
export const US_STATES_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson";

/**
 * Populated places (same Natural Earth provider): the capitals mode joins the
 * "Admin-0 capital" points to countries by ADM0_A3, using their French names.
 */
export const CAPITALS_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_populated_places.geojson";

/**
 * Country flags by ISO 3166-1 alpha-2 code (flagcdn.com): the flags mode shows
 * `FLAG_BASE + <iso2> + ".png"` and asks the player to click the matching country.
 */
export const FLAG_BASE = "https://flagcdn.com/w320/";

/**
 * Marine areas (same Natural Earth provider): oceans, seas, gulfs, straits… The
 * seas modes keep only the `ocean` and `sea` classes and quiz their French names.
 */
export const MARINE_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_geography_marine_polys.geojson";

/**
 * Whole-globe framing for the seas mode. Runs pole to pole on purpose: the Arctic
 * Ocean and Antarctica reach 90°, and cropping short of that would leave part of
 * a playable zone outside the map. Only safe because that mode is not Mercator.
 */
export const WORLD_BBOX: BBox = [
  [-180, -90],
  [180, 90],
];
export const US_BBOX: BBox = [
  [-125, 24.5],
  [-66.5, 49.5],
]; // contiguous US — Alaska & Hawaii are pulled into insets

// [ [west,south], [east,north] ] lon/lat box to frame a continent instead of its raw extent.
export const CONTINENT_BBOX: Record<string, BBox> = {
  Europe: [
    [-26, 34],
    [46, 72],
  ], // crops far-east Russia + distant Atlantic islands
  "North America": [
    [-170, 6],
    [-10, 74],
  ], // frames Alaska→Greenland & Panama, caps the Arctic
};

// Dense clusters pulled out of the main map into their own larger-scale panel.
// `region` = lon/lat box selecting members by centroid; `view` = box to frame in the panel.
export const INSETS: Record<string, Inset[]> = {
  "frontieres/etats-unis": [
    {
      title: "Hawaï",
      region: [
        [-161, 17],
        [-153, 23],
      ],
      view: [
        [-161, 18.3],
        [-154, 22.6],
      ],
    },
    {
      title: "Alaska",
      region: [
        [-190, 50],
        [-128, 73],
      ],
      view: [
        [-179, 51],
        [-129, 72],
      ],
    },
  ],
  "North America": [
    {
      title: "Caraïbes",
      region: [
        [-82, 10],
        [-58, 27],
      ],
      view: [
        [-86, 8],
        [-58, 28],
      ],
    },
  ],
  "frontieres/france-departements": [
    {
      title: "Île-de-France",
      region: [
        [1.6, 48.3],
        [3.3, 49.2],
      ],
      view: [
        [1.35, 48.05],
        [3.6, 49.3],
      ],
      corner: "top-right",
    },
  ],
};
