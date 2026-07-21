// Build-time extraction of the "Fleuves & rivières" datasets.
//
// Natural Earth ships rivers as raw hydrology, not as quiz material: there are no
// French names anywhere in the river files, a single river is split across several
// differently-named segments (the Nile is five, the Rhine is spelled three ways),
// and the French rivers only exist at 1:10m — two files totalling ~10 MB, far too
// much to pull at runtime for the ~30 rivers a player is asked about.
//
// So the curation happens here, once, and the game ships the result: this script
// resolves the segment names below into named rivers, keeps only the curated ones,
// simplifies the geometry, and writes two small assets next to the game data.
//
//   node scripts/build-rivers.mjs
//
// Re-run it only when the curated lists change. Every source name below is checked
// against the fetched data and an unknown one is a hard error, so a Natural Earth
// rename surfaces here rather than as a river silently missing from the game.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../jeugeo-frontend/src/game/data");

/** Metropolitan France, a little wider than the map's own framing. */
const FR_CLIP = [-5.6, 41, 10, 51.5];

/**
 * The French rivers, as `French name → source segment names`.
 *
 * Names are the ones a French player is taught, so the source's local spellings
 * are resolved here: `Maas` is the Meuse, `Mosel` the Moselle, `Schelde` the
 * Escaut, and `Sane` a typo for the Saône in the 1:10m file (the Europe
 * supplement spells it correctly, and both segments are kept — they cover
 * different stretches).
 *
 * Isère and Oise are missing from both sources and so cannot be quizzed.
 */
const FR_RIVERS = [
  // The fleuves — they reach the sea.
  { fr: "la Seine", src: ["Seine"] },
  { fr: "la Loire", src: ["Loire"] },
  { fr: "la Garonne", src: ["Garonne"] },
  // "Rhne" is the Lake Geneva crossing: the 1:10m file drops the accented letter
  // outright on two names, this one and the Saône below. Without it the Rhône is
  // drawn in two pieces with the lake missing between them.
  { fr: "le Rhône", src: ["Rhône", "Rhne"] },
  { fr: "le Rhin", src: ["Rhin", "Rhein"] },
  { fr: "la Meuse", src: ["Maas"] },
  { fr: "l'Adour", src: ["Adour"] },
  { fr: "la Charente", src: ["Charente"] },
  { fr: "la Somme", src: ["Somme"] },
  { fr: "la Vilaine", src: ["Vilaine"] },
  { fr: "l'Aude", src: ["Aude"] },
  { fr: "l'Escaut", src: ["Schelde"] },
  // The rivières — they flow into another river.
  { fr: "la Marne", src: ["Marne"] },
  { fr: "la Saône", src: ["Saône", "Sane"] },
  { fr: "le Doubs", src: ["Doubs"] },
  { fr: "l'Allier", src: ["Allier"] },
  { fr: "le Cher", src: ["Cher"] },
  { fr: "la Vienne", src: ["Vienne"] },
  { fr: "la Creuse", src: ["Creuse"] },
  { fr: "la Dordogne", src: ["Dordogne"] },
  { fr: "le Lot", src: ["Lot"] },
  { fr: "le Tarn", src: ["Tarn"] },
  { fr: "l'Aveyron", src: ["Aveyron"] },
  { fr: "la Durance", src: ["Durance"] },
  { fr: "l'Yonne", src: ["Yonne"] },
  { fr: "l'Aube", src: ["Aube"] },
  { fr: "l'Eure", src: ["Eure"] },
  { fr: "la Sarthe", src: ["Sarthe"] },
  { fr: "la Mayenne", src: ["Mayenne"] },
  { fr: "la Moselle", src: ["Mosel"] },
  { fr: "la Sarre", src: ["Sarre"] },
  { fr: "l'Ill", src: ["Ill"] },
  { fr: "l'Ariège", src: ["Ariège"] },
];

/**
 * The world rivers, per continent, as `French name → source segment names`.
 *
 * Natural Earth names each stretch of a long river after the local hydronym, so
 * most entries merge several: the Yangtze runs through four names before it is
 * called the Yangtze, and the Rhine is spelled differently on each bank. The
 * merge is also what makes the shape clickable end to end, as one answer.
 *
 * Continents are assigned here rather than derived from the geometry: a river is
 * quizzed on the continent a player places it on, and the Ural or the Amur would
 * otherwise land wherever their midpoint happens to fall.
 */
const WORLD_RIVERS = {
  Europe: [
    { fr: "la Volga", src: ["Volga"] },
    { fr: "le Danube", src: ["Danube", "Donau"] },
    { fr: "le Rhin", src: ["Rhine", "Rhein", "Rhin", "Nederrijn", "Waal", "Lek"] },
    { fr: "l'Elbe", src: ["Elbe"] },
    { fr: "la Loire", src: ["Loire"] },
    { fr: "la Seine", src: ["Seine"] },
    { fr: "le Rhône", src: ["Rhône"] },
    { fr: "la Garonne", src: ["Garonne"] },
    { fr: "le Tage", src: ["Tajo", "Tejo"] },
    { fr: "le Douro", src: ["Duero"] },
    { fr: "l'Èbre", src: ["Ebro"] },
    { fr: "le Pô", src: ["Po"] },
    { fr: "la Tamise", src: ["Thames"] },
    { fr: "la Vistule", src: ["Vistula"] },
    { fr: "l'Oder", src: ["Oder"] },
    { fr: "le Dniepr", src: ["Dnipro", "Dnepre"] },
    { fr: "le Dniestr", src: ["Dniester"] },
    { fr: "le Don", src: ["Don"] },
    { fr: "l'Oural", src: ["Ural"] },
    { fr: "la Kama", src: ["Kama"] },
    { fr: "la Petchora", src: ["Pechora"] },
    { fr: "la Dvina septentrionale", src: ["Severnaya Dvina"] },
    { fr: "la Daugava", src: ["Daugava"] },
    { fr: "la Neva", src: ["Neva"] },
    { fr: "la Drave", src: ["Drava"] },
    { fr: "la Tisza", src: ["Tisza", "Tisa"] },
    { fr: "le Glomma", src: ["Glomma"] },
  ],
  Asia: [
    { fr: "le Yangtsé", src: ["Yangtze", "Chang Jiang", "Jinsha", "Tongtian", "Tuotuo"] },
    { fr: "le fleuve Jaune", src: ["Huang"] },
    { fr: "le Mékong", src: ["Mekong", "Lancang", "Za"] },
    { fr: "le Gange", src: ["Ganges"] },
    { fr: "le Brahmapoutre", src: ["Brahmaputra", "Dihang", "Yarlung", "Maquan"] },
    { fr: "l'Indus", src: ["Indus", "Shiquan"] },
    { fr: "l'Ob", src: ["Ob"] },
    { fr: "l'Ienisseï", src: ["Yenisey", "Verkhniy Yenisey", "Malyy Yenisey"] },
    { fr: "la Léna", src: ["Lena"] },
    { fr: "l'Amour", src: ["Amur", "Heilong Jiang", "Argun’", "Hailar"] },
    { fr: "l'Irtych", src: ["Irtysh", "Ertis", "Ertix"] },
    { fr: "la Kolyma", src: ["Kolyma"] },
    { fr: "l'Amou-Daria", src: ["Amu  Darya"] },
    { fr: "le Syr-Daria", src: ["Syr Darya"] },
    { fr: "l'Euphrate", src: ["Euphrates", "Al Furat", "Firat"] },
    { fr: "le Tigre", src: ["Tigris", "Dicle"] },
    { fr: "l'Irrawaddy", src: ["Ayeyarwady", "Irrawaddy Delta"] },
    { fr: "la Salouen", src: ["Salween", "Nu", "Nmai"] },
    { fr: "la Godavari", src: ["Godävari"] },
    { fr: "l'Angara", src: ["Angara"] },
    { fr: "l'Aldan", src: ["Aldan"] },
    { fr: "l'Indigirka", src: ["Indigirka"] },
    { fr: "la Vilioui", src: ["Vilyuy"] },
    { fr: "le Songhua", src: ["Songhua"] },
    { fr: "le Tarim", src: ["Tarim"] },
    { fr: "la Sutlej", src: ["Sutlej"] },
    { fr: "la Yamuna", src: ["Yamuna"] },
    { fr: "la Krishna", src: ["Krishna"] },
    { fr: "la Narmada", src: ["Narmada"] },
    { fr: "l'Helmand", src: ["Helmand"] },
  ],
  Africa: [
    // The White Nile ("El Bahr el Abyad") is part of the Nil rather than an answer
    // of its own: it *is* the main stem between the equatorial lakes and Khartoum,
    // so quizzing it separately punched a hole through the middle of the Nile and
    // left it drawn as two detached pieces. The Blue Nile stays its own answer —
    // that one is a genuine tributary, joining at Khartoum.
    {
      fr: "le Nil",
      src: ["Nile", "El Bahr el Abyad", "Bahr el Jebel", "Albert Nile", "Victoria Nile", "Kagera"],
    },
    { fr: "le Nil Bleu", src: ["El Bahr el Azraq", "Abay"] },
    { fr: "le Congo", src: ["Congo", "Lualaba"] },
    { fr: "le Niger", src: ["Niger"] },
    { fr: "le Zambèze", src: ["Zambezi"] },
    { fr: "l'Orange", src: ["Orange"] },
    { fr: "le Limpopo", src: ["Limpopo"] },
    { fr: "le Sénégal", src: ["Sénégal", "Bafing"] },
    { fr: "l'Oubangui", src: ["Ubangi", "Uele"] },
    { fr: "le Kasaï", src: ["Kasai"] },
    { fr: "le Chari", src: ["Chari"] },
    { fr: "la Volta", src: ["Volta", "Mouhoun"] },
    { fr: "la Bénoué", src: ["Benue", "Bénoué"] },
    { fr: "l'Okavango", src: ["Okavango", "Cubango"] },
    { fr: "le Vaal", src: ["Vaal"] },
    { fr: "le Jubba", src: ["Jubba"] },
    { fr: "la Sangha", src: ["Sangha"] },
    { fr: "le Kafue", src: ["Kafue"] },
    { fr: "l'Atbara", src: ["Atbara"] },
    { fr: "le Kwango", src: ["Kwango"] },
    { fr: "l'Omo", src: ["Omo"] },
    { fr: "la Ruvuma", src: ["Ruvuma"] },
    { fr: "la Sanaga", src: ["Sanaga"] },
  ],
  "North America": [
    { fr: "le Mississippi", src: ["Mississippi"] },
    { fr: "le Missouri", src: ["Missouri", "Madison"] },
    { fr: "le Yukon", src: ["Yukon"] },
    { fr: "le Mackenzie", src: ["Mackenzie", "Slave", "Peace"] },
    { fr: "le Saint-Laurent", src: ["St. Lawrence"] },
    { fr: "le Rio Grande", src: ["Rio Grande"] },
    { fr: "la Columbia", src: ["Columbia"] },
    { fr: "la Snake", src: ["Snake"] },
    { fr: "l'Ohio", src: ["Ohio", "Allegheny"] },
    { fr: "l'Arkansas", src: ["Arkansas"] },
    { fr: "le Fraser", src: ["Fraser"] },
    {
      fr: "le Nelson",
      src: ["Nelson", "Saskatchewan", "North Saskatchewan", "South Saskatchewan"],
    },
    { fr: "la Churchill", src: ["Churchill"] },
    { fr: "la Tennessee", src: ["Tennessee"] },
    { fr: "l'Hudson", src: ["Hudson"] },
    { fr: "l'Athabasca", src: ["Athabasca"] },
    { fr: "la Liard", src: ["Liard"] },
    { fr: "l'Outaouais", src: ["Ottawa", "R. des Outaouais"] },
    { fr: "le Sacramento", src: ["Sacramento"] },
    { fr: "le Potomac", src: ["Potomac"] },
    { fr: "le Brazos", src: ["Brazos"] },
    { fr: "l'Usumacinta", src: ["Usumacinta"] },
    { fr: "le Thelon", src: ["Thelon"] },
    { fr: "la Koyukuk", src: ["Koyukuk"] },
  ],
  "South America": [
    { fr: "l'Amazone", src: ["Amazonas", "Marañón", "Ucayali"] },
    // "Grande" is two different rivers: the Brazilian one that heads the Paraná,
    // and the Bolivian Río Grande (Guapay), which drains the other way entirely —
    // into the Mamoré, and so into the Madeira. The clip keeps the Paraná basin
    // and leaves the Bolivian namesake out.
    { fr: "le Paraná", src: ["Paraná", "Grande", "Paranaíba"], clip: [-62, -35, -43, -14] },
    { fr: "l'Orénoque", src: ["Orinoco"] },
    { fr: "le Madeira", src: ["Madeira", "Mamoré", "Guaporé"] },
    { fr: "le São Francisco", src: ["São  Francisco"] },
    { fr: "l'Uruguay", src: ["Uruguay"] },
    { fr: "le Magdalena", src: ["Magdalena"] },
    { fr: "le Tocantins", src: ["Tocantins"] },
    { fr: "l'Araguaia", src: ["Araguaia"] },
    { fr: "le Xingu", src: ["Xingu"] },
    { fr: "le Tapajós", src: ["Tapajós", "Juruena"] },
    // Three unrelated rivers are named "Negro" in South America; the clip keeps
    // the Amazonian one and drops the Argentine and Uruguayan namesakes. The
    // Branco is left out: it is a tributary joining the Negro rather than an
    // upstream stretch of it, and the source does not carry the confluence, so
    // merging it in only added a piece floating clear of the river.
    { fr: "le Rio Negro", src: ["Negro"], clip: [-75, -6, -58, 6] },
    { fr: "le Japurá", src: ["Japurá", "Caquetá"] },
    { fr: "le Pilcomayo", src: ["Pilcomayo"] },
    { fr: "le Purús", src: ["Purús"] },
    { fr: "le Meta", src: ["Meta"] },
    { fr: "le Bío-Bío", src: ["Bío-Bío"] },
    { fr: "le Chubut", src: ["Chubut"] },
    { fr: "le Rio Salado", src: ["Salado"] },
    { fr: "le Neuquén", src: ["Neuquén"] },
  ],
  Oceania: [
    { fr: "le Murray", src: ["Murray"] },
    { fr: "le Darling", src: ["Darling", "Barwon", "Weir"] },
    { fr: "le Fitzroy", src: ["Fitzroy"] },
    { fr: "l'Ord", src: ["Ord"] },
    { fr: "la Daly", src: ["Daly"] },
    { fr: "la Mitchell", src: ["Mitchell"] },
    { fr: "la Katherine", src: ["Katherine"] },
    { fr: "le Waikato", src: ["Waikato"] },
    { fr: "le Waitaki", src: ["Waitaki"] },
    { fr: "le Purari", src: ["Purari"] },
    { fr: "le Mamberamo", src: ["Mamberamo"] },
    { fr: "le Digul", src: ["Digul"] },
  ],
};

async function fetchGeo(file) {
  process.stderr.write(`  fetching ${file}\n`);
  const r = await fetch(NE + file);
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r.json();
}

/** Every feature's line parts, as an array of coordinate arrays. */
function parts(geometry) {
  return geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
}

/**
 * Ramer–Douglas–Peucker, in degrees. The rivers are drawn at country scale or
 * wider, where the source's full detail is far below a pixel.
 */
function simplify(line, tol) {
  if (line.length <= 2) return line;
  let maxD = 0;
  let idx = 0;
  const [ax, ay] = line[0];
  const [bx, by] = line[line.length - 1];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = line[i];
    // Distance from the point to the segment [a, b] (to `a` if the segment is a point).
    const d = len
      ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
      : Math.hypot(px - ax, py - ay);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= tol) return [line[0], line[line.length - 1]];
  return [...simplify(line.slice(0, idx + 1), tol).slice(0, -1), ...simplify(line.slice(idx), tol)];
}

function round(line) {
  return line.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]);
}

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function insideClip(line, clip) {
  const [w, s, e, n] = clip;
  return line.some(([x, y]) => x >= w && x <= e && y >= s && y <= n);
}

/**
 * Resolve the curated entries against the source features.
 *
 * `clip` drops the parts outside a region, which is what separates two unrelated
 * rivers that share a name — Natural Earth files the American and the Argentine
 * Colorado under one entry, and the French list would otherwise pick up the Rhine
 * and the Meuse all the way to the North Sea.
 */
/**
 * The classes that make up a river's course. Where a river runs through a lake,
 * Natural Earth stops the "River" line at the shore and files the crossing as a
 * separate "Lake Centerline" carrying the same name — so keeping only "River"
 * leaves a hole at every lake, and a long river comes out looking dashed. The
 * Nile alone loses five degrees that way.
 */
const COURSE = new Set(["River", "Lake Centerline"]);

function build(entries, features, { tol, clip }) {
  const byName = new Map();
  for (const f of features) {
    if (!COURSE.has(f.properties.featurecla)) continue;
    const name = f.properties.name;
    if (!name) continue;
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(f);
  }

  const out = [];
  const missing = [];
  for (const entry of entries) {
    const { fr, src, continent } = entry;
    const box = entry.clip ?? clip;
    const lines = [];
    for (const name of src) {
      const feats = byName.get(name);
      if (!feats) {
        missing.push(`${fr} → "${name}"`);
        continue;
      }
      for (const f of feats)
        for (const line of parts(f.geometry)) {
          if (line.length < 2) continue; // the source carries a few empty parts
          if (box && !insideClip(line, box)) continue;
          lines.push(round(simplify(line, tol)));
        }
    }
    if (!lines.length) {
      missing.push(`${fr} → no geometry left after clipping`);
      continue;
    }
    out.push(continent ? { name: fr, continent, lines } : { name: fr, lines });
  }
  return { out, missing };
}

/**
 * Flag rivers whose parts do not join up. A merged river should come out as one
 * continuous course, so a part sitting on its own is the signature of a source
 * name that matched an unrelated river — South America alone has three "Negro" —
 * or of a tributary merged in as though it continued the main stem.
 *
 * The test is that a river's parts form a SINGLE connected component — parts are
 * unioned when any two come within `tol` degrees of each other, and more than one
 * group left over is a defect. Asking only "does every part have a neighbour?" is
 * not enough: a wrongly merged river usually arrives as several touching pieces
 * that happily vouch for one another while sitting nowhere near the real course.
 * That is exactly how the Bolivian Río Grande hid inside the Paraná.
 *
 * Branching is fine — a tributary joins its trunk and lands in the same component.
 * The threshold is deliberately tight: with the lake crossings included every
 * curated river connects well inside it, so a failure here is a real defect rather
 * than source coarseness.
 */
function disconnected(rivers, tol = 1) {
  const bad = [];
  const touch = (a, b) => {
    for (const p of a) for (const q of b) if (gap(p, q) <= tol) return true;
    return false;
  };
  for (const r of rivers) {
    const n = r.lines.length;
    if (n < 2) continue;
    const parent = [...Array(n).keys()];
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) if (touch(r.lines[i], r.lines[j])) parent[find(i)] = find(j);
    const roots = new Set();
    for (let i = 0; i < n; i++) roots.add(find(i));
    if (roots.size > 1) {
      // Name the stray group's extent — that is what identifies the intruder.
      const groups = new Map();
      for (let i = 0; i < n; i++) {
        const root = find(i);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(...r.lines[i]);
      }
      const sorted = [...groups.values()].sort((a, b) => b.length - a.length);
      const strays = sorted.slice(1).map((g) => {
        const xs = g.map((p) => p[0]);
        const ys = g.map((p) => p[1]);
        return `lon[${Math.min(...xs).toFixed(1)},${Math.max(...xs).toFixed(1)}] lat[${Math.min(...ys).toFixed(1)},${Math.max(...ys).toFixed(1)}]`;
      });
      bad.push(`${r.name} — ${roots.size} disjoint pieces; stray at ${strays.join("; ")}`);
    }
  }
  return bad;
}

const flat = Object.entries(WORLD_RIVERS).flatMap(([continent, list]) =>
  list.map((e) => ({ ...e, continent })),
);

process.stderr.write("Fleuves & rivières — building datasets\n");
const [world50, main10, europe10] = await Promise.all([
  fetchGeo("ne_50m_rivers_lake_centerlines.geojson"),
  fetchGeo("ne_10m_rivers_lake_centerlines.geojson"),
  fetchGeo("ne_10m_rivers_europe.geojson"),
]);

// The world modes are drawn at continent scale: 1:50m is plenty, and a coarse
// tolerance keeps the asset small. France is drawn far closer in, so it takes the
// 1:10m data (plus the Europe supplement, which is where its tributaries live)
// and a tolerance an order of magnitude finer.
const world = build(flat, world50.features, { tol: 0.08 });
const france = build(FR_RIVERS, [...main10.features, ...europe10.features], {
  tol: 0.008,
  clip: FR_CLIP,
});

const problems = [...world.missing, ...france.missing];
if (problems.length) {
  process.stderr.write("\nUnresolved source names — fix the curated lists:\n");
  for (const p of problems) process.stderr.write(`  ${p}\n`);
  process.exit(1);
}

const split = [...disconnected(world.out), ...disconnected(france.out)];
if (split.length) {
  process.stderr.write("\nRivers that came out in disjoint pieces — check for a name collision:\n");
  for (const s of split) process.stderr.write(`  ${s}\n`);
  process.exit(1);
}

/**
 * Emit a TypeScript module rather than JSON: the frontend tsconfig does not turn
 * on `resolveJsonModule`, and a module is what lets `data/rivers.ts` pull each
 * dataset with a dynamic `import()` so it is code-split and fetched only when its
 * mode is played.
 */
function emit(constName, rivers) {
  const body = rivers.map((r) => "  " + JSON.stringify(r) + ",").join("\n");
  return `// Generated by scripts/build-rivers.mjs — do not edit by hand.
// Curated rivers from Natural Earth, resolved to their French names and
// simplified. Re-generate with \`node scripts/build-rivers.mjs\`.
import type { RawRiver } from "../core/types.ts";

export const ${constName}: readonly RawRiver[] = [
${body}
];
`;
}

await mkdir(OUT, { recursive: true });
await Promise.all(
  [
    ["rivers-world.ts", "RIVERS_WORLD", world.out],
    ["rivers-france.ts", "RIVERS_FRANCE", france.out],
  ].map(([file, constName, rivers]) => {
    const src = emit(constName, rivers);
    const pts = rivers.reduce((a, r) => a + r.lines.reduce((b, l) => b + l.length, 0), 0);
    process.stderr.write(
      `  ${file}: ${rivers.length} rivers, ${pts} points, ${(src.length / 1024).toFixed(0)} KB\n`,
    );
    return writeFile(join(OUT, file), src);
  }),
);
process.stderr.write("\nRun `pnpm format` to reformat the generated modules.\n");
