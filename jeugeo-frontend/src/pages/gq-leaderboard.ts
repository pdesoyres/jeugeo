// Cross-user leaderboard for a mode (or "all" — cross-mode efficiency), fetched
// from the API. The mode comes from the URL (/leaderboard/:mode); the filter
// deep-links.
import { css, html, LitElement, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiLeaderboard } from "../game/core/api.ts";
import { CONTINENTS } from "../game/data/continents.ts";
import { continentLabel, MODES } from "../game/data/modes.ts";
import { navigate, paths } from "../game/core/router.ts";
import { currentProfileName } from "../game/core/session.ts";
import type { LeaderboardEntry } from "../game/core/types.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-page.ts";

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-leaderboard")
export class GqLeaderboard extends LitElement {
  @property() mode = "all";
  @state() private board: LeaderboardEntry[] | null = null; // null while loading

  static override styles = [
    base,
    fields,
    css`
      .filter-row {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 14px;
      }
      .filter-row label {
        color: var(--muted);
        font-size: 13px;
      }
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
    this.board = await apiLeaderboard(this.mode).catch(() => []);
  }

  override render() {
    const filter = this.mode;
    const cross = filter === "all";
    const me = currentProfileName();
    const fmt = (v: number): string => (cross ? Math.round(v) + "%" : Math.round(v) + " pts");
    const filterKeys = [...CONTINENTS.map((c) => c.key), ...Object.keys(MODES)];

    let body;
    if (this.board === null) body = html`<gq-message kind="empty">Chargement…</gq-message>`;
    else if (this.board.length === 0)
      body = html`<gq-message kind="empty">
        Aucun score enregistré${cross ? "" : " pour ce mode"}.<br />Lancez une partie !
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
        <div class="filter-row">
          <label for="rk-filter">Mode :</label>
          <select
            class="field"
            id="rk-filter"
            @change=${(e: Event) =>
              navigate(paths.leaderboard((e.target as HTMLSelectElement).value))}
          >
            <option value="all" ?selected=${cross}>Tous les modes</option>
            ${filterKeys.map(
              (k) =>
                html`<option value=${k} ?selected=${k === filter}>${continentLabel(k)}</option>`,
            )}
          </select>
        </div>
        <p class="note">
          ${cross
            ? "Meilleure efficacité (% du score max) par joueur, tous modes confondus."
            : "Meilleur score par joueur sur ce mode."}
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
