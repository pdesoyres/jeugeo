// Cross-user leaderboard for a mode, for a whole group of modes, or for
// everything played ("all"), fetched from the API. What to rank on comes from the
// URL (/leaderboard/capitales/europe, /leaderboard/capitales, /leaderboard/all);
// the filter deep-links.
//
// Only a single mode ranks on raw points. Anything spanning several modes ranks
// on efficiency (% of each mode's max), since a 45-country continent and a
// 13-region France do not put the same score within reach.
import { css, html, LitElement, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { apiLeaderboard } from "../core/api.ts";
import { toastError } from "../core/errors.ts";
import { modeLabel, scopeOf } from "../game/data/modes.ts";
import { navigate, paths } from "../core/router.ts";
import { currentProfileName } from "../core/session.ts";
import type { LeaderboardEntry } from "../core/types.ts";
import "../design-system/components/gq-loading.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-mode-filter.ts";
import "./components/gq-page.ts";

@customElement("gq-leaderboard")
export class GqLeaderboard extends LitElement {
  @property() mode = "all";
  @state() private board: LeaderboardEntry[] | null = null; // null while loading

  static override styles = [
    base,
    css`
      /* Level 3 — one ranked row, and the tint that marks the reader's own. */
      :host {
        /* Level 3 — one ranked row, and the tint that marks the reader's own.
           The three podium places are a *number on a paper badge* rather than a
           medal glyph: a rank is a figure, and the papers say which three. */
        --gq-leaderboard-row-padding: var(--gq-pad-row);
        --gq-leaderboard-row-radius: var(--gq-radius-3xl);
        --gq-leaderboard-row-bg: var(--gq-color-surface-sunken);
        --gq-leaderboard-row-border-color: var(--gq-color-border);
        --gq-leaderboard-row-bg-me: var(--gq-color-surface-selected);
        --gq-leaderboard-row-border-color-me: var(--gq-color-accent);
        --gq-leaderboard-row-shadow: var(--gq-shadow-sm);
        --gq-leaderboard-rank-size: var(--gq-space-9xl);
        --gq-leaderboard-rank-font-size: var(--gq-font-size-body-lg);
        --gq-leaderboard-rank-bg: transparent;
        --gq-leaderboard-rank-color: var(--gq-color-text-muted);
        --gq-leaderboard-score-font-size: var(--gq-font-size-title-sm);
        --gq-leaderboard-score-color: var(--gq-color-accent-ink);
        --gq-leaderboard-score-tracking: var(--gq-letter-spacing-numeric);
      }
      .note {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-small);
        margin: 0 0 var(--gq-space-lg);
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-xs);
      }
      .row {
        display: flex;
        align-items: center;
        gap: var(--gq-space-lg);
        padding: var(--gq-leaderboard-row-padding);
        border-radius: var(--gq-leaderboard-row-radius);
        background: var(--gq-leaderboard-row-bg);
        border: var(--gq-border-width-emphasis) solid var(--gq-leaderboard-row-border-color);
        box-shadow: var(--gq-leaderboard-row-shadow);
      }
      .row.me {
        border-color: var(--gq-leaderboard-row-border-color-me);
        background: var(--gq-leaderboard-row-bg-me);
      }
      .rank {
        flex: none;
        width: var(--gq-leaderboard-rank-size);
        height: var(--gq-leaderboard-rank-size);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--gq-radius-round);
        background: var(--gq-leaderboard-rank-bg);
        font-family: var(--gq-font-numeric);
        font-weight: var(--gq-font-weight-bold);
        font-size: var(--gq-leaderboard-rank-font-size);
        color: var(--gq-leaderboard-rank-color);
      }
      /* The podium: three scraps of paper, no medals. */
      .rank.p1 {
        --gq-leaderboard-rank-bg: var(--gq-color-tint-2);
        --gq-leaderboard-rank-color: var(--gq-color-tint-2-ink);
      }
      .rank.p2 {
        --gq-leaderboard-rank-bg: var(--gq-color-tint-6);
        --gq-leaderboard-rank-color: var(--gq-color-tint-6-ink);
      }
      .rank.p3 {
        --gq-leaderboard-rank-bg: var(--gq-color-tint-3);
        --gq-leaderboard-rank-color: var(--gq-color-tint-3-ink);
      }
      .name {
        flex: 1;
        font-weight: var(--gq-font-weight-semibold);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .games {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-small);
      }
      .score {
        font-family: var(--gq-font-numeric);
        font-weight: var(--gq-font-weight-bold);
        font-size: var(--gq-leaderboard-score-font-size);
        color: var(--gq-leaderboard-score-color);
        /* A column of figures, said twice: tabular figures so the digits line
           up, and the tracking a column wants — which is none. Stated rather
           than left to the default, because tracking a column is exactly how a
           column stops being one. */
        font-variant-numeric: tabular-nums;
        letter-spacing: var(--gq-leaderboard-score-tracking);
      }
    `,
  ];

  override willUpdate(changed: PropertyValues<this>): void {
    // The router reuses this element across /leaderboard/:mode navigations and
    // only updates `mode`, so reload whenever it changes (including first render).
    if (changed.has("mode")) void this.load();
  }

  private async load(): Promise<void> {
    this.board = null; // show the loading state while the new mode fetches
    this.board = await apiLeaderboard(this.mode).catch((err: unknown) => {
      toastError(err);
      return [];
    });
  }

  override render() {
    const filter = this.mode;
    // A mode key is the one with a slash in it; everything else spans several.
    const cross = !filter.includes("/");
    const me = currentProfileName();
    const fmt = (v: number): string => (cross ? Math.round(v) + "%" : Math.round(v) + " pts");

    let body;
    // null is "not in yet", an empty array is "nobody has played this": the second
    // is a sentence about the ranking, the first only means we have not got it.
    if (this.board === null) body = html`<gq-loading>Chargement du classement…</gq-loading>`;
    else if (this.board.length === 0)
      body = html`<gq-message kind="empty">
        Aucun score enregistré${scopeOf(filter)}.<br />Lancez une partie !
      </gq-message>`;
    else
      body = html`<div class="list">
        ${this.board.map(
          (o, i) => html`
            <div class="row ${o.name === me ? "me" : ""}">
              <span class="rank ${i < 3 ? `p${i + 1}` : ""}">${i + 1}</span>
              <span class="name">${o.name}</span>
              <span class="games">${o.games} partie${o.games > 1 ? "s" : ""}</span>
              <span class="score">${fmt(o.value)}</span>
            </div>
          `,
        )}
      </div>`;

    return html`
      <gq-page icon="trophy" heading="Classement">
        <gq-mode-filter
          mode=${filter}
          @select=${(e: CustomEvent<string>) => navigate(paths.leaderboard(e.detail))}
        ></gq-mode-filter>
        <p class="note">
          ${!cross
            ? "Meilleur score par joueur sur ce mode."
            : filter === "all"
              ? "Meilleure efficacité (% du score max) par joueur, tous modes confondus."
              : `Meilleure efficacité (% du score max) par joueur, sur les modes ${modeLabel(filter)}.`}
        </p>
        ${body}
      </gq-page>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-leaderboard": GqLeaderboard;
  }
}
