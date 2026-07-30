// The end-of-game recap as a Lit component, shown inside the question cartouche:
// the final score, per-mode stat lines, records, the mode leaderboard and the
// replay/menu/stats actions. The whole thing arrives as one property, filled by
// the page from what the game flow (engine/end.ts) announced. Two of its three
// actions are links (the menu, the mode's stats); replaying emits a bubbling
// event, since it starts a game rather than opening a page.
import { css, html, nothing } from "lit";
import { GqElement } from "../../design-system/element.ts";
import { customElement, property } from "lit/decorators.js";
import { paths } from "../../core/router.ts";
import { emit } from "../../lib/dom.ts";
import type { RecapData } from "../core/types.ts";
import { cartouche } from "./cartouche.ts";
import { icon, iconStyles } from "../../design-system/icons.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-recap")
export class GqRecap extends GqElement {
  /** The finished game's numbers; nothing is drawn until they are in. */
  @property({ attribute: false }) data: RecapData | null = null;

  static override styles = [
    cartouche,
    iconStyles,
    css`
      /* Level 3 — the final score, the mode's ranking under it, and the three
         actions at the foot. The card itself is the cartouche's. */
      :host {
        --gq-recap-score-font: var(--gq-font-display);
        --gq-recap-score-font-size: var(--gq-font-size-display);
        --gq-recap-score-color: var(--gq-color-accent-ink);
        --gq-recap-board-max-height: 150px;
        --gq-recap-board-row-padding: var(--gq-space-2xs) var(--gq-space-sm);
        --gq-recap-board-row-radius: var(--gq-radius-lg);
        --gq-recap-board-row-bg-me: var(--gq-color-accent-wash);
        --gq-recap-board-rank-width: var(--gq-space-5xl);
        --gq-recap-rank-bg: transparent;
        --gq-recap-rank-color: var(--gq-color-text-muted);
        --gq-recap-action-padding: var(--gq-space-sm) var(--gq-space-lg);
        --gq-recap-action-radius: var(--gq-radius-2xl);
        --gq-recap-action-bg: var(--gq-color-surface-raised);
        --gq-recap-action-border-color: var(--gq-color-border);
        --gq-recap-action-bg-primary: var(--gq-color-accent);
        --gq-recap-action-color-primary: var(--gq-color-text-on-accent);
      }
      .rc-title {
        font-size: var(--gq-font-size-caption);
        color: var(--gq-color-text-muted);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption-wider);
      }
      .rc-score {
        font-family: var(--gq-recap-score-font);
        font-size: var(--gq-recap-score-font-size);
        font-weight: var(--gq-font-weight-semibold);
        color: var(--gq-recap-score-color);
        line-height: var(--gq-line-height-flat);
        margin: var(--gq-space-3xs) 0;
      }
      .rc-line {
        font-size: var(--gq-font-size-body);
        color: var(--gq-color-text);
      }
      .rc-sub {
        font-size: var(--gq-font-size-small);
        color: var(--gq-color-text-muted);
        margin-top: var(--gq-space-3xs);
      }
      .rc-record {
        font-size: var(--gq-font-size-body-lg);
        font-weight: var(--gq-font-weight-extrabold);
        margin-top: var(--gq-space-xs);
      }
      .rc-record.perso {
        color: var(--gq-color-warning-ink);
      }
      .rc-record.global {
        color: var(--gq-color-accent-ink);
      }
      .rc-board {
        margin-top: var(--gq-space-md);
        text-align: left;
      }
      .rc-board-title {
        font-size: var(--gq-font-size-caption);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption);
        color: var(--gq-color-text-muted);
        margin-bottom: var(--gq-space-2xs);
      }
      .rc-board ol {
        list-style: none;
        margin: 0;
        padding: 0;
        max-height: var(--gq-recap-board-max-height);
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-3xs);
      }
      .rc-board li {
        display: flex;
        align-items: center;
        gap: var(--gq-space-sm);
        padding: var(--gq-recap-board-row-padding);
        border-radius: var(--gq-recap-board-row-radius);
        font-size: var(--gq-font-size-body);
      }
      .rc-board li.me {
        background: var(--gq-recap-board-row-bg-me);
        font-weight: var(--gq-font-weight-bold);
      }
      .rc-board .rk {
        flex: none;
        width: var(--gq-recap-board-rank-width);
        height: var(--gq-recap-board-rank-width);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--gq-radius-round);
        font-family: var(--gq-font-numeric);
        font-weight: var(--gq-font-weight-bold);
        background: var(--gq-recap-rank-bg);
        color: var(--gq-recap-rank-color);
      }
      /* The podium, as three scraps of paper. */
      .rc-board .rk.p1 {
        --gq-recap-rank-bg: var(--gq-color-tint-2);
        --gq-recap-rank-color: var(--gq-color-tint-2-ink);
      }
      .rc-board .rk.p2 {
        --gq-recap-rank-bg: var(--gq-color-tint-6);
        --gq-recap-rank-color: var(--gq-color-tint-6-ink);
      }
      .rc-board .rk.p3 {
        --gq-recap-rank-bg: var(--gq-color-tint-3);
        --gq-recap-rank-color: var(--gq-color-tint-3-ink);
      }
      .rc-board .nm {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .rc-board .sc {
        font-variant-numeric: tabular-nums;
        color: var(--gq-color-accent-ink);
        font-weight: var(--gq-font-weight-bold);
      }
      .rc-actions {
        display: flex;
        gap: var(--gq-space-xs);
        justify-content: center;
        margin-top: var(--gq-space-md);
      }
      .rc-actions gq-button::part(control) {
        font-size: var(--gq-font-size-body);
        border: var(--gq-border-width) solid var(--gq-recap-action-border-color);
        background: var(--gq-recap-action-bg);
        color: var(--gq-color-text);
        border-radius: var(--gq-recap-action-radius);
        padding: var(--gq-recap-action-padding);
        font-weight: var(--gq-font-weight-semibold);
      }
      .rc-actions gq-button.go::part(control) {
        background: var(--gq-recap-action-bg-primary);
        color: var(--gq-recap-action-color-primary);
        border: none;
      }
      .rc-actions gq-button:hover::part(control) {
        border-color: var(--gq-color-accent);
      }
    `,
  ];

  private renderRecord(record: RecapData["record"]) {
    if (record === "global")
      return html`<div class="rc-record global">${icon("trophy")} Nouveau record du monde !</div>`;
    if (record === "perso")
      return html`<div class="rc-record perso">${icon("medal")} Nouveau record personnel !</div>`;
    return nothing;
  }

  override render() {
    if (!this.data) return nothing;
    const { heading, score, lines, sub, record, board, me, continent } = this.data;
    return html`
      <div class="rc-title">Partie terminée — ${heading}</div>
      <div class="rc-score">${score} pts</div>
      ${lines.map((line) => html`<div class="rc-line">${line}</div>`)}
      <div class="rc-sub">${sub}</div>
      ${this.renderRecord(record)}
      <div class="rc-board">
        <div class="rc-board-title">Classement — ${heading}</div>
        <ol>
          ${board.map(
            (o, i) => html`
              <li class=${o.name === me ? "me" : ""}>
                <span class="rk ${i < 3 ? `p${i + 1}` : ""}">${i + 1}</span>
                <span class="nm">${o.name}</span>
                <span class="sc">${o.value}</span>
              </li>
            `,
          )}
        </ol>
      </div>
      <div class="rc-actions">
        <!-- Replaying restarts the mode in place; the two others leave for a page. -->
        <gq-button class="go" @click=${() => emit(this, "gq-replay", continent)}>
          ${icon("replay")} Rejouer
        </gq-button>
        <gq-button href=${paths.menu}>${icon("grid")} Nouvelle partie</gq-button>
        <gq-button href=${paths.stats(continent)}>${icon("chart")} Stats</gq-button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-recap": GqRecap;
  }
}
