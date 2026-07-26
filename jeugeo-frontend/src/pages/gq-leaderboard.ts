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

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-leaderboard")
export class GqLeaderboard extends LitElement {
  @property() mode = "all";
  @state() private board: LeaderboardEntry[] | null = null; // null while loading

  static override styles = [
    base,
    css`
      .note {
        color: var(--muted);
        font-size: 12px;
        margin: 0 0 12px;
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 11px 14px;
        border-radius: 12px;
        background: var(--panel-2);
        border: 1px solid transparent;
      }
      .row.me {
        border-color: var(--accent);
        background: #173b44;
      }
      .rank {
        width: 30px;
        text-align: center;
        font-family: var(--mono);
        font-weight: 700;
        font-size: 16px;
        color: var(--muted);
      }
      .name {
        flex: 1;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .games {
        color: var(--muted);
        font-size: 12px;
      }
      .score {
        font-family: var(--mono);
        font-weight: 700;
        font-size: 18px;
        color: var(--accent);
        font-variant-numeric: tabular-nums;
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
              <span class="rank">${i < 3 ? MEDALS[i] : i + 1}</span>
              <span class="name">${o.name}</span>
              <span class="games">${o.games} partie${o.games > 1 ? "s" : ""}</span>
              <span class="score">${fmt(o.value)}</span>
            </div>
          `,
        )}
      </div>`;

    return html`
      <gq-page heading="🏆 Classement">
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
