// D3 rendering of the click-the-shape map: playable zones, greyed context,
// clickable markers for micro-zones, and detached inset panels. This is a d3
// boundary module (selections/projections are heavily generic).
import {
  geoCentroid,
  geoEquirectangular,
  geoMercator,
  geoPath,
  pointer,
  type GeoPath,
  type GeoProjection,
} from "d3";
import { capitalFor } from "../data/capitals.ts";
import {
  CONTINENT_BBOX,
  DOT_NEAR,
  DOT_R,
  DOT_R_MAX,
  INSETS,
  PAD,
  PAD_TOP,
  RIVER_NEAR,
  RIVER_STEP,
} from "../core/constants.ts";
import { ctx, type D3Selection, mapBox, svg } from "../core/context.ts";
import { bboxPoints, centroidPx, inBox } from "../lib/geo.ts";
import { clearFlashLabel, flashCountryLabel } from "./labels.ts";
import { MODES, modeCache } from "../data/modes.ts";
import { loadedRivers } from "../data/rivers.ts";
import { loadedSeas } from "../data/seas.ts";
import { handleClick } from "./play.ts";
import type { Inset, Mode, Zone } from "../core/types.ts";

// path + dot for a feature, wherever it lives (main map or an inset panel)
export function marks(i: number): D3Selection {
  return svg.selectAll("[data-i='" + i + "']");
}

/** Toggle a class on a d3 selection for `ms`, then remove it (the wrong-click blink). */
export function flash(sel: D3Selection, cls: string, ms: number): void {
  sel.classed(cls, true);
  setTimeout(() => sel.classed(cls, false), ms);
}

export function drawMap(feats: Zone[], continentKey: string): void {
  // Shown first, then measured: a hidden svg has no box.
  svg.style("display", "block");
  const { W, H } = mapBox();
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  svg.selectAll("*").remove();
  svg.on(".place", null).classed("place-mode", false); // shed any place-mode handler
  ctx.labelPos = {};
  ctx.capPos = {};
  const defs = svg.append("defs");
  const g = svg.append("g");
  ctx.g = g;

  const mode = MODES[continentKey];
  // Capitals & flags modes reuse their continent's framing (bbox, insets, no country cover).
  const frameKey = mode?.continent ?? continentKey;
  const capMode = mode?.kind === "capital";
  // Both capitals and flags quiz whole countries: name them on hover, and never
  // hide a country blob. Only capitals additionally drop pins on the map.
  const labelled = capMode || mode?.kind === "flag";
  // Seas mode: the playable shapes are water, and the land is the reference the
  // player reads them from — so it is drawn on top, as a coastline mask.
  const seaMode = mode?.kind === "sea";
  svg.classed("sea-mode", seaMode);
  // Rivers mode: the playable shapes are lines drawn over the land, which stays
  // fully visible underneath as the reference the player reads them against.
  const riverMode = mode?.kind === "river";
  svg.classed("river-mode", riverMode);
  svg.on(".rivers", null); // shed any magnet left by a previous mode
  const riverPoints: RiverSamples[] = [];

  // Partition out dense clusters (e.g. the Caribbean) into separate panels.
  // Rivers borrow a continent's framing but not its insets: those select members
  // by centroid, and a river's centroid says nothing about where its course runs,
  // so every panel would come out empty.
  const insets: Inset[] = riverMode ? [] : INSETS[frameKey] || [];
  const insetOf = (f: Zone): Inset | undefined =>
    insets.find((ins) => inBox(geoCentroid(f) as [number, number], ins.region));
  const mainFeats = feats.filter((f) => !insetOf(f));

  // --- helpers shared by the main map and the inset panels ---
  // Draw greyed, non-clickable context countries (everything not in `playSet`).
  const addContext = (group: D3Selection, list: Zone[], pathGen: GeoPath): void => {
    group
      .selectAll("path.outside")
      .data(list)
      .enter()
      .append("path")
      .attr("class", "outside")
      .attr("d", pathGen);
  };
  // Seas mode. The 1:50m marine shapes stop short of the coastline and of each
  // other, leaving slivers of sea that belong to nothing — which the player is
  // bound to click. Each zone is therefore swollen by a fat same-colour stroke
  // until those slivers fall inside it, and its outline (a second, slightly
  // fatter copy underneath) is swollen with it: the frontier that gets drawn is
  // the approximate one. Deliberately inexact — the land is drawn on top and
  // hides whatever spills over it. Zones are drawn one group at a time so each
  // outline sits above the neighbours it overlaps.
  //
  // `playable: false` draws the same shapes as inert context: the junior mode
  // quizzes a shortlist, and the water left out of it still has to be painted —
  // in its own colour, so that "not asked about" reads as different from "not
  // found yet" rather than as water the player simply has not clicked.
  const addSeaZones = (
    group: D3Selection,
    list: Zone[],
    pathGen: GeoPath,
    proj: GeoProjection,
    playable = true,
  ): void => {
    list.forEach((f) => {
      const d = pathGen(f) ?? "";
      const zone = group.append("g");
      zone
        .append("path")
        .attr("class", playable ? "sea-rim" : "sea-rim sea-out-rim")
        .attr("d", d)
        .datum(f);
      const shape = zone
        .append("path")
        .attr("class", playable ? "country" : "sea-out")
        .attr("d", d)
        .datum(f);
      if (!playable) return; // no index, no label, no hit target
      const i = feats.indexOf(f);
      shape.attr("data-i", i).on("click auxclick", (e: Event) => {
        e.preventDefault();
        handleClick(i);
      });
      const c = centroidPx(f, pathGen, proj);
      if (c) ctx.labelPos[i] = c;
      if (pathGen.area(f) < 50) makeDot(zone, f, i, proj, DOT_R);
    });
  };
  // Rivers mode. A course is a line, so unlike every other mode the zone has no
  // interior to aim at: at the width it is legible at it is a three-pixel target.
  // Widening an invisible hit band under each course does not really solve it
  // either — in a network as dense as the French one the bands of neighbouring
  // rivers overlap, and whichever was drawn last quietly steals the clicks meant
  // for the other. So the rivers are magnetized instead, the same answer this map
  // already gives micro-states: the course nearest the cursor is the one selected,
  // and the player only has to be near the right river rather than on it.
  // `riverPoints` collects the screen-space samples that search runs on.
  //
  // `playable: false` draws the same courses as inert context: the junior mode
  // quizzes a shortlist, and the rest of the network still has to be on the map —
  // in its own muted tone, so "not asked about" reads as different from "not found
  // yet" rather than as a river the player simply has not clicked.
  const addRivers = (
    group: D3Selection,
    list: Zone[],
    pathGen: GeoPath,
    proj: GeoProjection,
    playable = true,
  ): void => {
    list.forEach((f) => {
      const d = pathGen(f) ?? "";
      if (!d) return; // entirely outside the framing
      if (!playable) {
        group.append("path").attr("class", "river-out").attr("d", d);
        return;
      }
      const i = feats.indexOf(f);
      // `pointer-events: none` in the stylesheet: the magnet reads the pointer off
      // the svg root, so the courses themselves never need to take a hit.
      const node = group
        .append("path")
        .attr("class", "country river")
        .attr("d", d)
        .attr("data-i", i)
        .node() as SVGPathElement | null;
      if (node) riverPoints.push({ i, pts: samplePath(node) });
      const c = centroidPx(f, pathGen, proj);
      if (c) ctx.labelPos[i] = c;
    });
  };
  // Draw the playable countries (interactive) + markers for the ones too small to hit.
  const addPlayable = (
    group: D3Selection,
    list: Zone[],
    pathGen: GeoPath,
    proj: GeoProjection,
  ): void => {
    const paths = group
      .selectAll("path.country")
      .data(list)
      .enter()
      .append("path")
      .attr("class", "country")
      .attr("d", pathGen)
      .attr("data-i", (d: Zone) => feats.indexOf(d))
      .on("click auxclick", (e: Event, d: Zone) => {
        e.preventDefault();
        handleClick(feats.indexOf(d));
      });
    if (labelled) addHover(paths); // capitals/flags name the country only while hovered
    list.forEach((f) => {
      const i = feats.indexOf(f);
      const c = centroidPx(f, pathGen, proj);
      if (c) ctx.labelPos[i] = c;
      if (capMode) storeCapitalPos(f, i, proj);
      if (pathGen.area(f) >= 50) return;
      makeDot(group, f, i, proj, DOT_R, labelled);
    });
  };

  // --- main map ---
  // Reserve a right-hand column for inset panels, shifting the continent left.
  const reserveR = insets.length
    ? insetLayout(W, H, 0, insets[0]!.corner, insets.length).PW + 28
    : PAD;
  // Fit to a fixed geographic box when defined (Europe/N.America/France), else the features' extent.
  const bbox = CONTINENT_BBOX[frameKey] || mode?.bbox;
  const fitTarget = bbox
    ? bboxPoints(bbox)
    : ({ type: "FeatureCollection", features: mainFeats } as GeoJSON.FeatureCollection);
  const centerLon = bbox ? (bbox[0][0] + bbox[1][0]) / 2 : geoCentroid(fitTarget)[0];
  // Mercator stretches the polar seas past any usable scale — those modes ask
  // for an equirectangular projection instead.
  const projection = (mode?.proj === "equirectangular" ? geoEquirectangular() : geoMercator())
    .rotate([-centerLon, 0])
    .fitExtent(
      [
        [PAD, PAD_TOP],
        [W - reserveR, H - PAD],
      ],
      fitTarget,
    );
  projection.clipExtent([
    [0, 0],
    [W - reserveR, H],
  ]); // crop outside the viewport / reserved column
  const path = geoPath(projection);

  const playSet = new Set(feats); // sovereign continent countries
  // Main-map context = everything not playable AND not pulled into an inset region.
  let outside = (ctx.allFeatures ?? []).filter((f) => !playSet.has(f) && !insetOf(f));
  // Sub-national modes hide the country blob their own zones cover. Every other
  // mode declares no `cover`: the land is the reference the player reads the
  // water, the rivers or the flags against, so all of it stays on the map.
  if (mode?.cover) outside = outside.filter((f) => f.properties.NAME !== mode.cover);
  if (seaMode) {
    // Paint the map's own rectangle as water, leaving the letterbox bands around
    // it showing the svg's hatching — nothing out there is clickable.
    const [[bx0, by0], [bx1, by1]] = path.bounds(fitTarget);
    g.append("rect")
      .attr("class", "sea-bg")
      .attr("x", bx0)
      .attr("y", by0)
      .attr("width", bx1 - bx0)
      .attr("height", by1 - by0);
    // Clip to that rectangle so the swollen halos cannot bleed into the hatching.
    defs
      .append("clipPath")
      .attr("id", "sea-clip")
      .append("rect")
      .attr("x", bx0)
      .attr("y", by0)
      .attr("width", bx1 - bx0)
      .attr("height", by1 - by0);
    const water = g.append("g").attr("clip-path", "url(#sea-clip)");
    // Water first, land over it: the coastlines trim the swollen sea shapes.
    // Land is `pointer-events: none`, so clicks still reach the water beneath.
    // The water this mode does not quiz goes down first, under the playable
    // zones, so a shared frontier is drawn by the zone the player can click.
    addSeaZones(water, outOfPlayWater(feats, mode), path, projection, false);
    addSeaZones(water, mainFeats, path, projection);
    addContext(water, outside, path);
  } else if (riverMode) {
    // Land first as the backdrop, then the network on top: the courses are what
    // is played, and they have to stay readable over whatever they cross.
    addContext(g, outside, path);
    addRivers(g, outOfPlayRivers(feats, mode), path, projection, false);
    addRivers(g, mainFeats, path, projection);
    enableRiverMagnet(riverPoints);
  } else {
    addContext(g, outside, path); // other continents + non-sovereign territories, greyed
    addPlayable(g, mainFeats, path, projection); // continent countries minus inset clusters
  }

  // Overlay grouping borders (e.g. region outlines over the departments) to help orient.
  const ov = mode?.overlay;
  if (ov && modeCache[ov]) {
    g.append("g")
      .selectAll("path")
      .data(modeCache[ov])
      .enter()
      .append("path")
      .attr("class", "region-border")
      .attr("d", path);
  }

  // --- inset panels (drawn last, on top of the main map) ---
  insets.forEach((ins, idx) => {
    const members = feats.filter((f) => insetOf(f) === ins);
    drawInset(ins, idx, members, feats, W, H, defs, projection, insets.length, capMode, labelled);
  });

  enableDotMagnet();
}

// The water a seas mode leaves out of play — everything loaded but not quizzed.
// Empty unless the mode carries a shortlist, so the full mode draws as before.
function outOfPlayWater(feats: Zone[], mode: Mode | undefined): Zone[] {
  if (!mode?.seas) return [];
  const playing = new Set(feats);
  return loadedSeas().filter((f) => !playing.has(f));
}

/** A playable river reduced to screen-space points, for the magnet's search. */
interface RiverSamples {
  i: number;
  pts: [number, number][];
}

/**
 * Walk a rendered course and return a point every `RIVER_STEP` pixels along it.
 * Measuring the true distance from the cursor to a path is not something SVG will
 * do for us, so the magnet works on these samples instead — close enough at a
 * step this fine, and a flat array of a few thousand points is far cheaper to scan
 * on every pointer move than any exact solution would be.
 */
function samplePath(node: SVGPathElement): [number, number][] {
  const len = node.getTotalLength();
  const pts: [number, number][] = [];
  for (let at = 0; at <= len; at += RIVER_STEP) {
    const p = node.getPointAtLength(at);
    pts.push([p.x, p.y]);
  }
  const end = node.getPointAtLength(len); // always include the mouth
  pts.push([end.x, end.y]);
  return pts;
}

/**
 * Magnetize the course nearest the cursor: highlight it, and route any click to
 * it. This is what makes a line as easy to hit as a country — the player aims at
 * a river rather than tracing it. Locked courses are skipped so a river already
 * played cannot be picked again, and nothing is selected past `RIVER_NEAR`, which
 * leaves an empty stretch of map genuinely empty.
 */
function enableRiverMagnet(rivers: RiverSamples[]): void {
  let active: number | null = null;
  const setActive = (i: number | null): void => {
    if (i === active) return;
    if (active !== null) marks(active).classed("near", false);
    active = i;
    if (active !== null) marks(active).classed("near", true);
  };
  svg.on("pointermove.rivers", (e: PointerEvent) => {
    const [mx, my] = pointer(e);
    let best: number | null = null;
    let bestD = RIVER_NEAR;
    for (const r of rivers) {
      // A river the player has already answered is out of play.
      if (svg.select(`path.river[data-i='${r.i}'].locked`).size()) continue;
      for (const [x, y] of r.pts) {
        const d = Math.hypot(mx - x, my - y);
        if (d < bestD) {
          bestD = d;
          best = r.i;
        }
      }
    }
    setActive(best);
  });
  svg.on("pointerleave.rivers", () => setActive(null));
  // Any button validates a pick, matching the marker magnet; block the context
  // menu and the middle-click autoscroll that would otherwise fire with it.
  svg.on("click.rivers auxclick.rivers", (e: Event) => {
    e.preventDefault();
    if (active === null) return;
    const picked = active;
    setActive(null); // hand the course over to whatever state the answer puts it in
    handleClick(picked);
  });
  svg.on("contextmenu.rivers", (e: Event) => e.preventDefault());
}

// The rivers a mode leaves out of play — everything loaded but not quizzed.
// Empty unless the mode carries a shortlist, so the full modes draw as before.
function outOfPlayRivers(feats: Zone[], mode: Mode | undefined): Zone[] {
  if (!mode?.riverSubset) return [];
  const playing = new Set(feats);
  return loadedRivers(mode.rivers ?? "france").filter((f) => !playing.has(f));
}

// Capitals/flags modes: reveal a zone's name while the cursor is over it, and
// clear it on leave. `data-i` on each element gives the feats index to name.
function addHover(sel: D3Selection): void {
  sel
    .on("mouseenter.hover", function (this: Element) {
      flashCountryLabel(+(this.getAttribute("data-i") ?? -1), "");
    })
    .on("mouseleave.hover", clearFlashLabel);
}

// Project a feature's capital and remember its screen position (capitals mode),
// using whichever projection drew the feature (main map or an inset panel).
function storeCapitalPos(f: Zone, i: number, proj: GeoProjection): void {
  const cap = capitalFor(f);
  if (!cap) return;
  const p = proj([cap.lon, cap.lat]);
  if (p && !isNaN(p[0])) ctx.capPos[i] = [p[0], p[1]];
}

// Drop a capital pin + its name at the true coordinates, in a persistent layer
// (capitals accumulate as the game is played).
export function placeCapital(i: number): void {
  const s = ctx.state;
  const p = ctx.capPos[i];
  if (!s || !p) return;
  const cap = capitalFor(s.feats[i]!);
  if (!cap) return;
  let layer: D3Selection = svg.select("#cap-layer");
  if (layer.empty()) layer = svg.append("g").attr("id", "cap-layer");
  const mark = layer.append("g").attr("class", "cap-mark");
  mark.append("circle").attr("class", "cap-pin").attr("cx", p[0]).attr("cy", p[1]).attr("r", 4);
  mark
    .append("text")
    .attr("class", "cap-label")
    .attr("x", p[0])
    .attr("y", p[1] - 9)
    .text(cap.name);
}

// Create a clickable marker for a country too small to hit precisely.
function makeDot(
  group: D3Selection,
  f: Zone,
  i: number,
  proj: GeoProjection,
  baseR: number,
  hover = false,
): void {
  const c = proj(geoCentroid(f));
  if (!c || isNaN(c[0])) return;
  const dot = group
    .append("circle")
    .attr("class", "country dot")
    .attr("data-i", i)
    .attr("cx", c[0])
    .attr("cy", c[1])
    .attr("r", baseR)
    .attr("data-baser", baseR)
    .on("click auxclick", (e: Event) => {
      e.preventDefault();
      handleClick(i);
    });
  if (hover) addHover(dot);
}

// Grow the marker nearest the cursor (and its hit area) so micro-states are easy to click.
// While a marker is magnetized, a click anywhere nearby selects it — even in empty sea —
// since the underlying shape is too small to hit precisely.
let activeDot: SVGCircleElement | null = null;
function enableDotMagnet(): void {
  const dots = svg.selectAll("circle.dot").nodes() as SVGCircleElement[];
  activeDot = null;
  const reset = (): void => {
    activeDot = null;
    for (const d of dots) {
      d.setAttribute("r", d.getAttribute("data-baser") ?? "");
      d.classList.remove("near");
    }
  };
  svg.on("pointermove.dots", (e: PointerEvent) => {
    const [mx, my] = pointer(e);
    let best: SVGCircleElement | null = null,
      bestD = Infinity;
    for (const d of dots) {
      if (d.classList.contains("locked")) continue; // played & locked: not selectable
      const dist = Math.hypot(mx - +(d.getAttribute("cx") ?? 0), my - +(d.getAttribute("cy") ?? 0));
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    activeDot = best && bestD < DOT_NEAR ? best : null;
    for (const d of dots) {
      const base = +(d.getAttribute("data-baser") ?? 0);
      if (d === activeDot) {
        d.setAttribute("r", (base + (DOT_R_MAX - base) * (1 - bestD / DOT_NEAR)).toFixed(1));
        d.classList.add("near");
      } else {
        d.setAttribute("r", String(base));
        d.classList.remove("near");
      }
    }
  });
  svg.on("pointerleave.dots", reset);
  // Any mouse button validates a pick (right/middle too); block the context menu & autoscroll.
  // Route a click near the magnetized marker to it — unless the click landed directly on a
  // playable country or marker, whose own handler already runs.
  svg.on("click.dots auxclick.dots", (e: Event) => {
    e.preventDefault();
    if (!activeDot) return;
    const target = e.target as Element;
    if (target.classList && target.classList.contains("country")) return;
    handleClick(+(activeDot.getAttribute("data-i") ?? 0));
  });
  svg.on("contextmenu.dots", (e: Event) => e.preventDefault());
}

interface InsetBox {
  PX: number;
  PY: number;
  PW: number;
  PH: number;
}

// Position/size of inset panel #idx, on the right, stacked upward.
function insetLayout(
  W: number,
  H: number,
  idx: number,
  corner: string | undefined,
  total = 1,
): InsetBox {
  const gap = 12;
  const avail = H - PAD_TOP - 20; // vertical room for the column
  let PW = Math.min(640, Math.round(W * 0.5));
  let PH = Math.min(Math.round(PW * 0.76), avail);
  // Several stacked panels (e.g. Alaska + Hawaï): shrink each so they all fit.
  if (total > 1) {
    PH = Math.min(PH, Math.floor((avail - gap * (total - 1)) / total));
    PW = Math.min(PW, Math.round(PH / 0.76));
  }
  const PX = W - PW - 14;
  const PY =
    corner === "top-right"
      ? PAD_TOP + 14 + idx * (PH + gap) // stack downward from the top
      : H - PH - 14 - idx * (PH + gap); // default: stack upward from the bottom
  return { PX, PY, PW, PH };
}

// Render one detached panel (e.g. the Caribbean) at a larger scale, on the right.
function drawInset(
  ins: Inset,
  idx: number,
  members: Zone[],
  feats: Zone[],
  W: number,
  H: number,
  defs: D3Selection,
  mainProj: GeoProjection,
  total = 1,
  capMode = false,
  labelled = false,
): void {
  const { PX, PY, PW, PH } = insetLayout(W, H, idx, ins.corner, total);

  // Locator rectangle: where the panel's region sits on the main map, + leader lines to the panel.
  const [[vw, vs], [ve, vn]] = ins.view;
  const pts = (
    [
      [vw, vs],
      [ve, vs],
      [ve, vn],
      [vw, vn],
    ] as [number, number][]
  )
    .map((c) => mainProj(c))
    .filter((p): p is [number, number] => Boolean(p));
  if (pts.length === 4) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const lx0 = Math.min(...xs),
      lx1 = Math.max(...xs),
      ly0 = Math.min(...ys),
      ly1 = Math.max(...ys);
    const link = svg.append("g"); // drawn above the map, below the panel
    const dx = PX + PW / 2 - (lx0 + lx1) / 2,
      dy = PY + PH / 2 - (ly0 + ly1) / 2;
    let a: [number, number][], b: [number, number][]; // the two locator→panel corner pairs
    if (Math.abs(dx) >= Math.abs(dy)) {
      const lx = dx > 0 ? lx1 : lx0,
        px = dx > 0 ? PX : PX + PW;
      a = [
        [lx, ly0],
        [px, PY],
      ];
      b = [
        [lx, ly1],
        [px, PY + PH],
      ];
    } else {
      const ly = dy > 0 ? ly1 : ly0,
        py = dy > 0 ? PY : PY + PH;
      a = [
        [lx0, ly],
        [PX, py],
      ];
      b = [
        [lx1, ly],
        [PX + PW, py],
      ];
    }
    [a, b].forEach(([p, q]) =>
      link
        .append("line")
        .attr("class", "leader")
        .attr("x1", p![0])
        .attr("y1", p![1])
        .attr("x2", q![0])
        .attr("y2", q![1]),
    );
    link
      .append("rect")
      .attr("class", "locator")
      .attr("x", lx0)
      .attr("y", ly0)
      .attr("width", lx1 - lx0)
      .attr("height", ly1 - ly0);
  }

  const clipId = "inset-clip-" + idx;
  defs
    .append("clipPath")
    .attr("id", clipId)
    .append("rect")
    .attr("x", PX)
    .attr("y", PY)
    .attr("width", PW)
    .attr("height", PH)
    .attr("rx", 10);

  const panel = svg.append("g").attr("class", "inset");
  panel
    .append("rect")
    .attr("class", "inset-bg")
    .attr("x", PX)
    .attr("y", PY)
    .attr("width", PW)
    .attr("height", PH)
    .attr("rx", 10);

  const content = panel.append("g").attr("clip-path", `url(#${clipId})`);

  const proj = geoMercator()
    .rotate([-((ins.view[0][0] + ins.view[1][0]) / 2), 0])
    .fitExtent(
      [
        [PX + 8, PY + 26],
        [PX + PW - 8, PY + PH - 8],
      ],
      bboxPoints(ins.view),
    );
  proj.clipExtent([
    [PX, PY],
    [PX + PW, PY + PH],
  ]);
  const ipath = geoPath(proj);

  // context coastlines around the cluster (Florida, Yucatán, S. America…), greyed
  const contextFeats = (ctx.allFeatures ?? []).filter((f) => !members.includes(f));
  content
    .selectAll("path.outside")
    .data(contextFeats)
    .enter()
    .append("path")
    .attr("class", "outside")
    .attr("d", ipath);

  // playable islands + markers (share data-i / click with the main map)
  const ipaths = content
    .selectAll("path.country")
    .data(members)
    .enter()
    .append("path")
    .attr("class", "country")
    .attr("d", ipath)
    .attr("data-i", (d: Zone) => feats.indexOf(d))
    .on("click auxclick", (e: Event, d: Zone) => {
      e.preventDefault();
      handleClick(feats.indexOf(d));
    });
  if (labelled) addHover(ipaths);
  members.forEach((f) => {
    const i = feats.indexOf(f);
    const c = centroidPx(f, ipath, proj);
    if (c) ctx.labelPos[i] = c;
    if (capMode) storeCapitalPos(f, i, proj);
    if (ipath.area(f) >= 50) return;
    makeDot(content, f, i, proj, DOT_R - 1, labelled);
  });

  // border + title
  panel
    .append("rect")
    .attr("class", "inset-frame")
    .attr("x", PX)
    .attr("y", PY)
    .attr("width", PW)
    .attr("height", PH)
    .attr("rx", 10);
  panel
    .append("text")
    .attr("class", "inset-title")
    .attr("x", PX + 12)
    .attr("y", PY + 17)
    .text(ins.title);
}
