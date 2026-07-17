// Cross-player leaderboard for a mode (or "all" — cross-mode efficiency). The
// mode comes from the URL (/classement/:mode); the filter deep-links.
import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { CONTINENTS, continentLabel } from "../continents.ts";
import { MODES } from "../modes.ts";
import { navigate, paths } from "../router.ts";
import { leaderboardData, store } from "../store.ts";
import { GqScreen } from "./gq-screen.ts";

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-leaderboard")
export class GqLeaderboard extends GqScreen {
  @property() mode = "all";

  override render() {
    const filter = this.mode;
    const cross = filter === "all";
    const board = leaderboardData(filter);
    const fmt = (v: number): string => (cross ? Math.round(v) + "%" : Math.round(v) + " pts");
    const filterKeys = [...CONTINENTS.map((c) => c.key), ...Object.keys(MODES)];

    return html`
      <div class="card wide">
        <div class="card-head">
          <h2>🏆 Classement</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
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
        ${board.length
          ? html`<div class="rank-list">
              ${board.map(
                (o, i) => html`
                  <div class="rank-row ${o.id === store.currentId ? "me" : ""}">
                    <span class="rank">${i < 3 ? MEDALS[i] : i + 1}</span>
                    <span class="rname">${o.name}</span>
                    <span class="rgames">${o.games} partie${o.games > 1 ? "s" : ""}</span>
                    <span class="rscore">${fmt(o.value)}</span>
                  </div>
                `,
              )}
            </div>`
          : html`<div class="empty">
              Aucun score enregistré${cross ? "" : " pour ce mode"}.<br />Lancez une partie !
            </div>`}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-leaderboard": GqLeaderboard;
  }
}
