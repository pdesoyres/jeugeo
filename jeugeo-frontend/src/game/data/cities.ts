// City lists for the "place the city" modes.
import type { City } from "../core/types.ts";

// Junior = large, instantly-recognisable cities, spread out so a rough guess scores.
export const CITIES_JUNIOR: City[] = [
  { name: "Paris", lat: 48.8566, lon: 2.3522 },
  { name: "Marseille", lat: 43.2965, lon: 5.3698 },
  { name: "Lyon", lat: 45.764, lon: 4.8357 },
  { name: "Toulouse", lat: 43.6045, lon: 1.444 },
  { name: "Nice", lat: 43.7102, lon: 7.262 },
  { name: "Nantes", lat: 47.2184, lon: -1.5536 },
  { name: "Strasbourg", lat: 48.5734, lon: 7.7521 },
  { name: "Montpellier", lat: 43.6108, lon: 3.8767 },
  { name: "Bordeaux", lat: 44.8378, lon: -0.5792 },
  { name: "Lille", lat: 50.6292, lon: 3.0573 },
  { name: "Rennes", lat: 48.1173, lon: -1.6778 },
  { name: "Brest", lat: 48.3904, lon: -4.4861 },
  { name: "Le Havre", lat: 49.4944, lon: 0.1079 },
  { name: "Toulon", lat: 43.1242, lon: 5.928 },
  { name: "Dijon", lat: 47.322, lon: 5.0415 },
  { name: "Clermont-Ferrand", lat: 45.7772, lon: 3.087 },
];

// Normal = junior set plus mid-size cities; some sit close together, demanding precision.
export const CITIES_NORMAL: City[] = CITIES_JUNIOR.concat([
  { name: "Reims", lat: 49.2583, lon: 4.0317 },
  { name: "Saint-Étienne", lat: 45.4397, lon: 4.3872 },
  { name: "Le Mans", lat: 48.0061, lon: 0.1996 },
  { name: "Angers", lat: 47.4784, lon: -0.5632 },
  { name: "Grenoble", lat: 45.1885, lon: 5.7245 },
  { name: "Nîmes", lat: 43.8367, lon: 4.3601 },
  { name: "Tours", lat: 47.3941, lon: 0.6848 },
  { name: "Limoges", lat: 45.8336, lon: 1.2611 },
  { name: "Amiens", lat: 49.8941, lon: 2.2958 },
  { name: "Perpignan", lat: 42.6887, lon: 2.8948 },
  { name: "Metz", lat: 49.1193, lon: 6.1757 },
  { name: "Besançon", lat: 47.2378, lon: 6.0241 },
  { name: "Orléans", lat: 47.9029, lon: 1.9093 },
  { name: "Mulhouse", lat: 47.7508, lon: 7.3359 },
  { name: "Caen", lat: 49.1829, lon: -0.3707 },
  { name: "Nancy", lat: 48.6921, lon: 6.1844 },
  { name: "Avignon", lat: 43.9493, lon: 4.8055 },
  { name: "Poitiers", lat: 46.5802, lon: 0.3404 },
  { name: "La Rochelle", lat: 46.1603, lon: -1.1511 },
  { name: "Pau", lat: 43.2951, lon: -0.3708 },
  { name: "Bayonne", lat: 43.4929, lon: -1.4748 },
  { name: "Annecy", lat: 45.8992, lon: 6.1294 },
  { name: "Ajaccio", lat: 41.9192, lon: 8.7386 },
  { name: "Troyes", lat: 48.2973, lon: 4.0744 },
  { name: "Lorient", lat: 47.7477, lon: -3.37 },
  { name: "Valence", lat: 44.9334, lon: 4.8924 },
]);
