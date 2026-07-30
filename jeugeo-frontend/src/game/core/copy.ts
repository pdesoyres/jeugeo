// The game's own French copy, and the only place it is written.
//
// `core/errors.ts` is this file's counterpart for everything the *backend* can
// refuse; this one holds everything the *game* says while it is being played —
// the instruction on the question card, the countdown, the sentence after a
// click, and the two lines the recap sums a round up with.
//
// It exists for the same reason `errors.ts` does: a sentence written where it
// happens to be needed is a sentence nobody can find again. The engine
// (`engine/play.ts`, `place.ts`, `end.ts`) decides *what happened*; this module
// decides *how it is said*. So a wording is changed here, once, and reviewing
// the app's voice means reading one file rather than grepping three.
//
// **A theme never reaches this file.** Dressing the app — a palette, a face, an
// icon, a border — is one decision; the words are another, and the words are not
// the theme's to make. What a theme may do is choose whether an icon stands next
// to a sentence, which is markup and lives in the component. Nothing here is a
// glyph, and nothing here should become one: an emoji inside a sentence is a
// theme decision smuggled into the copy, which is exactly how 🎯 🎉 👏 ended up
// hard-coded in the turn loop.
//
// Numbers arrive as arguments rather than being interpolated by the caller,
// because agreement is part of the wording: "1 essai" and "2 essais" is a French
// rule, not an engine one.

/** What the question card asks, per kind of round. */
export const promptLabels = {
  place: "Placez sur la carte",
  capital: "Quel pays a pour capitale",
  flag: "Cliquez sur le pays de ce drapeau",
  find: "Cliquez sur",
} as const;

/** What the header counts, per kind of round — the unit beside the tally. */
export const progressLabels = {
  place: "Villes",
  capital: "Capitales",
  flag: "Drapeaux",
  sea: "Mers",
  river: "Cours d'eau",
  country: "Pays",
} as const;

/** The three beats before the clock starts, and the word that starts it. */
export const countdown = ["3", "2", "1", "Partez !"] as const;

/** A zone found on the first try, or on a later one — the points are the news. */
export const scored = (points: number): string => `Bravo ! +${points} points`;

/** A wrong click with tries still in hand. */
export const triesLeft = (lives: number): string =>
  `Non, encore ${lives} essai${lives > 1 ? "s" : ""}`;

/** Out of tries: the answer is given rather than kept, because this is a quiz. */
export const revealed = (name: string): string => `Raté ! C'était : ${name}`;

/** A city placed, by how close the click landed. `distance` is already formatted. */
export const placed = {
  bullseye: (points: number): string => `Dans le mille ! +${points} pts`,
  close: (distance: string, points: number): string => `Excellent — ${distance} · +${points} pts`,
  near: (distance: string, points: number): string => `Pas mal — ${distance} · +${points} pts`,
  far: (distance: string, points: number): string => `${distance} · +${points} pts`,
} as const;

/** The game reached the server, or it did not — the only failure this file knows. */
export const gameNotSaved = "Votre partie n'a pas pu être enregistrée. Vérifiez votre connexion.";

/** The two tallies under the recap's score, for a round of placing cities. */
export const placeRecap = (s: {
  found: number;
  total: number;
  perfect: number;
  avgKm: number;
  bestKm: number;
  avgSeconds: number | string;
}): string[] => [
  `${s.found}/${s.total} villes à moins de 50 km · ${s.perfect} dans le mille`,
  `Distance moy. ${s.avgKm} km · meilleure ${s.bestKm} km · ${s.avgSeconds}s moy.`,
];

/** And the line that reads them back — praise, or the way to score higher. */
export const placeVerdict = (s: { found: number; total: number; perfect: number }): string =>
  s.perfect === s.total
    ? "Sans-faute parfait !"
    : s.found === s.total
      ? "Toutes les villes bien placées !"
      : "Plus c'est rapide et précis, plus ça rapporte.";

/** The same pair, for a round of finding zones. */
export const findRecap = (s: {
  found: number;
  total: number;
  perfect: number;
  wrong: number;
  precision: number;
  avgSeconds: number | string;
}): string[] => [
  `${s.found}/${s.total} trouvés · ${s.perfect} sans faute · ${s.avgSeconds}s moy.`,
  `${s.precision}% de précision · ${s.wrong} clic${s.wrong > 1 ? "s" : ""} raté${s.wrong > 1 ? "s" : ""}`,
];

/** What was left on the map — named there, so the verdict only has to count. */
export const findVerdict = (missed: number): string =>
  missed
    ? `${missed} non trouvé${missed > 1 ? "s" : ""} — nommé${missed > 1 ? "s" : ""} sur la carte`
    : "Sans-faute parfait !";
