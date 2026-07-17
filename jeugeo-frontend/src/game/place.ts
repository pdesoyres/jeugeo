// "Place the city" mode: a France backdrop and a locate-by-click turn loop that
// scores each guess by distance and speed. Its own map + result rendering (d3).
import { geoMercator, geoPath, pointer } from "d3";
import { apiRecords } from "./api.ts";
import { FR_BBOX, PAD, PAD_TOP } from "./constants.ts";
import { ctx, svg } from "./context.ts";
import { $ } from "./dom.ts";
import { bboxPoints, computePlaceScore, fmtDist, haversine, shuffle } from "./geo.ts";
import {
  flashPrompt,
  setFeedback,
  setRecords,
  setToolbar,
  startTimer,
  stopTimer,
  updateStats,
} from "./hud.ts";
import { MODES } from "./modes.ts";
import { showEndScreen } from "./screens/end.ts";
import type { City, Zone } from "./types.ts";

export async function setupPlaceGame(modeKey: string, basemap: Zone[]): Promise<void> {
  const my = ctx.runToken;
  ctx.inGame = true;
  const mode = MODES[modeKey]!;
  const cities = mode.cities!;
  const order = shuffle(cities.map((_c, i) => i));
  // Records captured before this game, to detect a new best at the end.
  const rec = await apiRecords(modeKey).catch(() => ({ best: 0, bestAll: 0 }));
  if (my !== ctx.runToken) return; // player left during the fetch
  ctx.state = {
    continent: modeKey, // kept as the storage/leaderboard key
    kind: "place",
    cities,
    basemap,
    feats: [],
    order,
    nameFn: () => "",
    dmax: mode.dmax,
    projection: null,
    idx: -1,
    score: 0,
    found: 0, // cities placed within 50 km
    perfect: 0, // within 15 km — "bullseye"
    wrong: 0, // beyond 150 km — drags precision down
    attempts: 0,
    maxLives: 0,
    lives: 0,
    lockSolved: false,
    locked: false,
    startedAt: 0,
    timerRAF: null,
    solveTimes: [],
    distances: [],
    missed: [], // unused here, kept so shared end-screen code is happy
    rounds: [],
    gameStartedAt: performance.now(),
    bestBefore: rec.best,
    bestAllBefore: rec.bestAll,
  };
  drawPlaceMap(basemap);

  $("#prompt").style.display = "none";
  $("#prompt-recap").style.display = "none";
  setToolbar(true);
  updateStats();
  setRecords(rec.best, rec.bestAll);
  $("#gate-start").style.display = "";
  $("#gate-count").style.display = "none";
  $("#gate").style.display = "flex";
}

export function drawPlaceMap(basemap: Zone[]): void {
  const main = $("main");
  const W = main.clientWidth,
    H = main.clientHeight;
  svg.style("display", "block").attr("viewBox", `0 0 ${W} ${H}`);
  svg.selectAll("*").remove();
  svg.on(".dots", null); // shed any click-mode handlers
  ctx.g = svg.append("g");

  const centerLon = (FR_BBOX[0][0] + FR_BBOX[1][0]) / 2;
  const projection = geoMercator()
    .rotate([-centerLon, 0])
    .fitExtent(
      [
        [PAD, PAD_TOP],
        [W - PAD, H - PAD],
      ],
      bboxPoints(FR_BBOX),
    );
  projection.clipExtent([
    [0, 0],
    [W, H],
  ]);
  const path = geoPath(projection);
  ctx.state!.projection = projection;

  // greyed neighbours for context, then France itself drawn from its regions
  ctx.g
    .selectAll("path.outside")
    .data((ctx.allFeatures ?? []).filter((f) => f.properties.NAME !== "France"))
    .enter()
    .append("path")
    .attr("class", "outside")
    .attr("d", path);
  ctx.g
    .selectAll("path.place-land")
    .data(basemap)
    .enter()
    .append("path")
    .attr("class", "place-land")
    .attr("d", path);

  svg.append("g").attr("id", "place-layer"); // holds the per-round result marks
  svg.classed("place-mode", true);
  svg.on("click.place", handlePlaceClick).on("contextmenu.place", (e: Event) => e.preventDefault());
}

export function nextPlace(): void {
  const s = ctx.state!;
  s.idx++;
  if (s.idx >= s.order.length) {
    stopTimer();
    void showEndScreen();
    return;
  }
  s.locked = false;
  svg.select("#place-layer").selectAll("*").remove();
  const city = s.cities![s.order[s.idx]!]!;
  $("#target-name").textContent = city.name;
  $("#prompt").classList.remove("flash-good", "flash-bad");
  $("#lives").innerHTML = ""; // no lives in place mode
  setFeedback("", "");
  updateStats();
  s.startedAt = performance.now();
  startTimer();
}

function handlePlaceClick(e: Event): void {
  const s = ctx.state;
  if (!s || s.kind !== "place" || s.locked) return;
  const [mx, my] = pointer(e, svg.node());
  const lonlat = s.projection!.invert!([mx, my]);
  if (!lonlat || isNaN(lonlat[0])) return;
  s.locked = true;
  stopTimer();

  const city = s.cities![s.order[s.idx]!]!;
  const dist = haversine(lonlat[1], lonlat[0], city.lat, city.lon);
  const elapsed = performance.now() - s.startedAt;
  const pts = computePlaceScore(dist, elapsed, s.dmax!);

  s.score += pts;
  s.solveTimes.push(elapsed);
  s.distances!.push(dist);
  if (dist <= 15) s.perfect++;
  if (dist <= 50) s.found++;
  if (dist > 150) s.wrong++;
  s.rounds.push({
    code: city.name,
    name: city.name,
    found: dist <= 50,
    distKm: Math.round(dist),
    timeMs: Math.round(elapsed),
    points: pts,
  });

  drawPlaceResult([mx, my], city, dist);
  let msg: string, kind: string;
  if (dist <= 15) {
    msg = `🎯 Dans le mille ! +${pts} pts`;
    kind = "good";
  } else if (dist <= 50) {
    msg = `Excellent — ${fmtDist(dist)} · +${pts} pts`;
    kind = "good";
  } else if (dist <= 150) {
    msg = `Pas mal — ${fmtDist(dist)} · +${pts} pts`;
    kind = "warn";
  } else {
    msg = `${fmtDist(dist)} · +${pts} pts`;
    kind = "bad";
  }
  setFeedback(msg, kind);
  flashPrompt(dist <= 50 ? "good" : "bad");
  updateStats();
  setTimeout(nextPlace, 1700);
}

// Draw the player's guess, the true location, the link between them and the distance.
function drawPlaceResult(guessXY: [number, number], city: City, dist: number): void {
  const layer = svg.select("#place-layer");
  layer.selectAll("*").remove();
  const real = ctx.state!.projection!([city.lon, city.lat])!;
  const [gx, gy] = guessXY;
  layer
    .append("line")
    .attr("class", "guess-line")
    .attr("x1", gx)
    .attr("y1", gy)
    .attr("x2", real[0])
    .attr("y2", real[1]);
  layer.append("circle").attr("class", "guess-pin").attr("cx", gx).attr("cy", gy).attr("r", 7);
  layer.append("circle").attr("class", "guess-dot").attr("cx", gx).attr("cy", gy).attr("r", 2);
  layer
    .append("circle")
    .attr("class", "real-pin")
    .attr("cx", real[0])
    .attr("cy", real[1])
    .attr("r", 6);
  layer
    .append("text")
    .attr("class", "place-city-label")
    .attr("x", real[0])
    .attr("y", real[1] - 12)
    .text(city.name);
  // distance badge, nudged off the line so it doesn't sit under the dashes
  layer
    .append("text")
    .attr("class", "dist-label")
    .attr("x", (gx + real[0]) / 2)
    .attr("y", (gy + real[1]) / 2 - 6)
    .text(fmtDist(dist));
}
