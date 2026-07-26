// Cross-user leaderboard for a mode (or "all" — cross-mode efficiency), fetched
// from the API. The mode comes from the URL (/leaderboard/:mode); the filter
// deep-links.
import { html, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { apiLeaderboard } from "../game/core/api.ts";
import { CONTINENTS } from "../game/data/continents.ts";
import { continentLabel, MODES } from "../game/data/modes.ts";
import { navigate, paths } from "../game/core/router.ts";
import { currentProfileName } from "../game/core/session.ts";
import type { LeaderboardEntry } from "../game/core/types.ts";
import { GqScreen } from "../game/components/gq-screen.ts";

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-leaderboard")
export class GqLeaderboard extends GqScreen {
  @property() mode = "all";
  @state() private board: LeaderboardEntry[] | null = null; // null while loading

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
    if (this.board === null) body = html`<div class="empty">Chargement…</div>`;
    else if (this.board.length === 0)
      body = html`<div class="empty">
        Aucun score enregistré${cross ? "" : " pour ce mode"}.<br />Lancez une partie !
      </div>`;
    else
      body = html`<div class="rank-list">
        ${this.board.map(
          (o, i) => html`
            <div class="rank-row ${o.name === me ? "me" : ""}">
              <span class="rank">${i < 3 ? MEDALS[i] : i + 1}</span>
              <span class="rname">${o.name}</span>
              <span class="rgames">${o.games} partie${o.games > 1 ? "s" : ""}</span>
              <span class="rscore">${fmt(o.value)}</span>
            </div>
          `,
        )}
      </div>`;

    return html`
      <div class="page">
        <div class="page-inner">
          <h2 class="page-title">🏆 Classement</h2>
          <div class="filter-row">
            <label for="rk-filter">Mode :</label>
            <select
              class="filter"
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
          <p class="rank-note">
            ${cross
              ? "Meilleure efficacité (% du score max) par joueur, tous modes confondus."
              : "Meilleur score par joueur sur ce mode."}
          </p>
          ${body}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-leaderboard": GqLeaderboard;
  }
}
