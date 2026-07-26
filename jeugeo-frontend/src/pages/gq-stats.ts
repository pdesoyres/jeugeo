// Per-user statistics for a mode (or "all" — cross-mode efficiency). Fetches the
// user's games from the API; the mode comes from the URL (/stats/:mode) and the
// filter deep-links to a new URL.
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { apiListGames } from "../game/core/api.ts";
import { BASE_POINTS } from "../game/core/constants.ts";
import { CONTINENTS } from "../game/data/continents.ts";
import { continentLabel, MODES } from "../game/data/modes.ts";
import { navigate, paths } from "../game/core/router.ts";
import { currentProfileName } from "../game/core/session.ts";
import type { Game } from "../game/core/types.ts";
import { GqScreen } from "../game/components/gq-screen.ts";

@customElement("gq-stats")
export class GqStats extends GqScreen {
  @property() mode = "all";
  @state() private games: Game[] | null = null; // null while loading

  override connectedCallback(): void {
    super.connectedCallback();
    void this.load();
  }

  private async load(): Promise<void> {
    this.games = await apiListGames().catch(() => []);
  }

  override render() {
    const filter = this.mode;
    const filterKeys = [...CONTINENTS.map((c) => c.key), ...Object.keys(MODES)];
    const header = html`
      <h2 class="page-title">📊 Stats</h2>
      <p class="page-sub">Statistiques de <b>${currentProfileName() ?? ""}</b></p>
      <div class="filter-row">
        <label for="st-filter">Mode :</label>
        <select
          class="filter"
          id="st-filter"
          @change=${(e: Event) => navigate(paths.stats((e.target as HTMLSelectElement).value))}
        >
          <option value="all" ?selected=${filter === "all"}>Tous les modes</option>
          ${filterKeys.map(
            (k) => html`<option value=${k} ?selected=${k === filter}>${continentLabel(k)}</option>`,
          )}
        </select>
      </div>
    `;

    if (this.games === null)
      return html`<div class="page">
        <div class="page-inner">
          ${header}
          <div class="empty">Chargement…</div>
        </div>
      </div>`;

    const games = this.games.filter((gm) => filter === "all" || gm.continent === filter);
    const n = games.length;
    // Across modes the max score differs, so raw points aren't comparable: the
    // "all" view switches to efficiency (% of the max), comparable everywhere.
    const cross = filter === "all";
    const pctOf = (gm: Game): number =>
      gm.total ? (100 * gm.score) / (gm.total * BASE_POINTS) : 0;
    const metric = (gm: Game): number => (cross ? pctOf(gm) : gm.score);
    const best = games.reduce((m, gm) => Math.max(m, metric(gm)), 0);
    const avgVal = n ? games.reduce((a, gm) => a + metric(gm), 0) / n : 0;
    const fmt = (v: number): string => (cross ? Math.round(v) + "%" : String(Math.round(v)));
    const timed = games.filter((gm) => gm.avgTimeMs > 0);
    const avgSpeed = timed.length
      ? Math.round(timed.reduce((a, gm) => a + gm.avgTimeMs, 0) / timed.length / 1000)
      : "—";
    const sumFound = games.reduce((a, gm) => a + gm.found, 0);
    const sumWrong = games.reduce((a, gm) => a + (gm.wrong || 0), 0);
    const accuracy = sumFound + sumWrong ? Math.round((100 * sumFound) / (sumFound + sumWrong)) : 0;
    const perfects = games.reduce((a, gm) => a + gm.perfect, 0);

    // Games come newest-first from the API; show the histogram oldest → newest.
    const histGames = games.slice(0, 40).reverse();
    const maxM = Math.max(1, ...histGames.map(metric));

    const body =
      n === 0
        ? html`<div class="empty">
            Aucune partie enregistrée${filter !== "all" ? " pour ce mode" : ""}.<br />Lancez une
            partie !
          </div>`
        : html`
            <div class="stat-grid">
              <div class="stat-box"><b>${n}</b><small>Parties</small></div>
              <div class="stat-box">
                <b>${fmt(best)}</b><small>${cross ? "Meilleure perf." : "Meilleur score"}</small>
              </div>
              <div class="stat-box">
                <b>${fmt(avgVal)}</b><small>${cross ? "Perf. moyenne" : "Score moyen"}</small>
              </div>
              <div class="stat-box"><b>${avgSpeed}s</b><small>Vitesse moyenne</small></div>
              <div class="stat-box"><b>${accuracy}%</b><small>Précision</small></div>
              <div class="stat-box"><b>${perfects}</b><small>Sans-faute</small></div>
            </div>
            <div class="hist-title">
              ${cross ? "Efficacité" : "Score"} par partie
              ${n > 40 ? "(40 dernières)" : "(ancienne → récente)"}
            </div>
            <div class="hist">
              ${histGames.map((gm) => {
                const h = cross ? metric(gm) : (100 * metric(gm)) / maxM;
                const d = new Date(gm.date).toLocaleDateString("fr-FR", {
                  day: "2-digit",
                  month: "2-digit",
                });
                return html`<div class="bar" style="height:${Math.max(3, Math.round(h))}%">
                  <span class="tip"
                    >${Math.round(pctOf(gm))}% · ${gm.score} pts · ${continentLabel(gm.continent)} ·
                    ${d}</span
                  >
                </div>`;
              })}
            </div>
          `;

    return html`<div class="page"><div class="page-inner">${header}${body}</div></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-stats": GqStats;
  }
}
