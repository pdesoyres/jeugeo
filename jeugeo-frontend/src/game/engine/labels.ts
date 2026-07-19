// On-map country labels: a transient single label for a click, and the
// end-of-game naming of every unfound zone (nudged apart to avoid overlap).
import { PAD_TOP } from "../core/constants.ts";
import { ctx, type D3Selection, svg } from "../core/context.ts";
import { $ } from "../lib/dom.ts";

// Show a country's name on the map (transient, replaces any previous one).
export function flashCountryLabel(i: number, cls: string): void {
  const s = ctx.state;
  if (!s) return;
  let layer: D3Selection = svg.select("#flash-labels");
  if (layer.empty()) layer = svg.append("g").attr("id", "flash-labels");
  layer.selectAll("*").remove();
  const p = ctx.labelPos[i];
  if (!p) return;
  layer
    .append("text")
    .attr("class", "country-label " + (cls || ""))
    .attr("x", p[0])
    .attr("y", p[1])
    .text(s.nameFn(s.feats[i]!));
}

export function clearFlashLabel(): void {
  svg.select("#flash-labels").remove();
}

interface LabelItem {
  // oxlint-disable-next-line typescript/no-explicit-any
  node: any;
  ax: number;
  ay: number;
  w: number;
  h: number;
}

interface Placed {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

// Write the names of unfound zones on the map, nudging them apart to avoid overlap.
export function labelMissed(): void {
  const s = ctx.state;
  if (!s) return;
  svg.select("#labels").remove();
  if (!s.missed.length) return;
  const main = $("main");
  const W = main.clientWidth,
    H = main.clientHeight;
  const layer: D3Selection = svg.append("g").attr("id", "labels");
  const items: LabelItem[] = [];
  s.missed.forEach((i) => {
    const p = ctx.labelPos[i];
    if (!p) return;
    const node = layer.append("text").attr("class", "country-label").text(s.nameFn(s.feats[i]!));
    const w = node.node()!.getComputedTextLength();
    items.push({ node, ax: p[0], ay: p[1], w, h: 13 });
  });
  const placed: Placed[] = [];
  const offsets = [
    [0, 0],
    [0, -13],
    [0, 13],
    [15, -13],
    [-15, -13],
    [15, 13],
    [-15, 13],
    [0, -26],
    [0, 26],
    [26, 0],
    [-26, 0],
    [0, -39],
    [0, 39],
  ];
  const hit = (a: Placed, b: Placed): boolean =>
    Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 2 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + 1;
  items.sort((a, b) => a.ay - b.ay || a.ax - b.ax);
  items.forEach((it) => {
    let pick: Placed | null = null;
    for (const [dx, dy] of offsets) {
      let cx = it.ax + (dx as number),
        cy = it.ay + (dy as number);
      cx = Math.max(it.w / 2 + 3, Math.min(W - it.w / 2 - 3, cx));
      cy = Math.max(PAD_TOP + 6, Math.min(H - 6, cy));
      const cand: Placed = { cx, cy, w: it.w, h: it.h };
      if (!placed.some((p) => hit(cand, p))) {
        pick = cand;
        break;
      }
    }
    if (!pick) pick = { cx: it.ax, cy: it.ay, w: it.w, h: it.h }; // last resort: keep at anchor
    it.node.attr("x", pick.cx).attr("y", pick.cy);
    placed.push(pick);
    if (Math.hypot(pick.cx - it.ax, pick.cy - it.ay) > 6)
      layer
        .insert("line", ":first-child")
        .attr("class", "label-leader")
        .attr("x1", it.ax)
        .attr("y1", it.ay)
        .attr("x2", pick.cx)
        .attr("y2", pick.cy - 4);
  });
}
