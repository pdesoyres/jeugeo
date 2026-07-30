// Per-user statistics for a mode, for a whole group of modes, or for everything
// played ("all"). Fetches the user's games from the API; what to narrow to comes
// from the URL (/stats/capitales/europe, /stats/capitales, /stats/all) and the
// filter deep-links to a new one.
//
// Narrowing happens here rather than server-side: the page has every game of the
// profile in hand, and a group is nothing more than a prefix of a mode key.
import { css, html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { apiListGames } from "../core/api.ts";
import { toastError } from "../core/errors.ts";
import { BASE_POINTS } from "../game/core/constants.ts";
import { modeLabel, scopeOf } from "../game/data/modes.ts";
import { navigate, paths } from "../core/router.ts";
import { currentProfileName } from "../core/session.ts";
import type { Game } from "../core/types.ts";
import "../design-system/components/gq-loading.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-mode-filter.ts";
import "./components/gq-page.ts";

@customElement("gq-stats")
export class GqStats extends LitElement {
  @property() mode = "all";
  @state() private games: Game[] | null = null; // null while loading

  static override styles = [
    base,
    css`
      /* Level 3 — the three tallies, and the histogram under them. The bars are
         drawn by height from the markup (see CLAUDE.md on style-src-attr); what
         is themable is everything around that one inline value. */
      :host {
        --gq-stats-box-bg: var(--gq-color-surface-sunken);
        --gq-stats-box-border-color: var(--gq-color-border);
        --gq-stats-box-shadow: var(--gq-shadow-sm);
        --gq-stats-box-radius: var(--gq-radius-3xl);
        --gq-stats-box-padding: var(--gq-pad-control);
        --gq-stats-box-font: var(--gq-font-numeric);
        --gq-stats-box-font-size: var(--gq-font-size-title-md);
        --gq-stats-hist-height: 140px;
        --gq-stats-bar-min-width: var(--gq-space-xs);
        --gq-stats-bar-gradient: linear-gradient(
          var(--gq-color-accent-hover),
          var(--gq-color-accent)
        );
        --gq-stats-bar-shadow: var(--gq-shadow-sm);
        --gq-stats-bar-radius: var(--gq-radius-xs) var(--gq-radius-xs) 0 0;
        --gq-stats-bar-opacity-hover: 0.7;
        --gq-stats-tip-bg: var(--gq-color-canvas-deep);
        --gq-stats-tip-color: var(--gq-color-text-on-canvas);
        --gq-stats-tip-border-color: var(--gq-color-canvas-deep);
        --gq-stats-tip-radius: var(--gq-radius-xl);
        --gq-stats-tip-padding: var(--gq-space-2xs) var(--gq-space-md);
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: var(--gq-space-md);
        margin-bottom: var(--gq-space-3xl);
      }
      .box {
        background: var(--gq-stats-box-bg);
        border: var(--gq-border-width-emphasis) solid var(--gq-stats-box-border-color);
        border-radius: var(--gq-stats-box-radius);
        box-shadow: var(--gq-stats-box-shadow);
        padding: var(--gq-stats-box-padding);
      }
      .box b {
        font-family: var(--gq-stats-box-font);
        font-size: var(--gq-stats-box-font-size);
        font-weight: var(--gq-font-weight-semibold);
        display: block;
      }
      .box small {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-caption);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption);
      }
      .hist-title {
        font-size: var(--gq-font-size-body);
        color: var(--gq-color-text-muted);
        margin-bottom: var(--gq-space-xs);
      }
      .hist {
        display: flex;
        align-items: flex-end;
        gap: var(--gq-space-2xs);
        height: var(--gq-stats-hist-height);
        padding: var(--gq-space-sm) 0;
        border-bottom: var(--gq-border-width) solid var(--gq-color-border);
      }
      .bar {
        flex: 1;
        min-width: var(--gq-stats-bar-min-width);
        background: var(--gq-stats-bar-gradient);
        box-shadow: var(--gq-stats-bar-shadow);
        border-radius: var(--gq-stats-bar-radius);
        position: relative;
        transition: opacity var(--gq-transition);
      }
      .bar:hover {
        opacity: var(--gq-stats-bar-opacity-hover);
      }
      .tip {
        position: absolute;
        bottom: 100%;
        left: 50%;
        transform: translateX(-50%);
        margin-bottom: var(--gq-space-xs);
        white-space: nowrap;
        background: var(--gq-stats-tip-bg);
        color: var(--gq-stats-tip-color);
        border: var(--gq-border-width) solid var(--gq-stats-tip-border-color);
        border-radius: var(--gq-stats-tip-radius);
        padding: var(--gq-stats-tip-padding);
        font-size: var(--gq-font-size-caption);
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--gq-transition-fast);
        z-index: var(--gq-z-tooltip);
      }
      .bar:hover .tip {
        opacity: 1;
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    void this.load();
  }

  private async load(): Promise<void> {
    this.games = await apiListGames().catch((err: unknown) => {
      // An empty list would read as "you have never played": say what happened.
      toastError(err);
      return [];
    });
  }

  /** The shell and its filter, identical whether the games have arrived or not. */
  private page(body: unknown) {
    return html`
      <gq-page
        icon="chart"
        heading="Stats"
        .sub=${html`Statistiques de <b>${currentProfileName() ?? ""}</b>`}
      >
        <gq-mode-filter
          mode=${this.mode}
          @select=${(e: CustomEvent<string>) => navigate(paths.stats(e.detail))}
        ></gq-mode-filter>
        ${body}
      </gq-page>
    `;
  }

  override render() {
    const filter = this.mode;
    // The filter is drawn either way (see page()); only the figures are missing, and
    // "aucune partie enregistrée" is not what is true yet.
    if (this.games === null)
      return this.page(html`<gq-loading>Chargement des parties…</gq-loading>`);

    // "all" keeps everything; a mode key keeps itself; a group key keeps the
    // modes under it — which, mode keys being hierarchical, is a prefix test.
    const games = this.games.filter(
      (gm) => filter === "all" || gm.continent === filter || gm.continent.startsWith(filter + "/"),
    );
    const n = games.length;
    // Across modes the max score differs, so raw points aren't comparable: any
    // view spanning several modes — "all", or a whole group — switches to
    // efficiency (% of the max), which is comparable everywhere. Only a mode key
    // (the one with a slash in it) stands for a single mode.
    const cross = !filter.includes("/");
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
        ? html`<gq-message kind="empty">
            Aucune partie enregistrée${scopeOf(filter)}.<br />Lancez une partie !
          </gq-message>`
        : html`
            <div class="grid">
              <div class="box"><b>${n}</b><small>Parties</small></div>
              <div class="box">
                <b>${fmt(best)}</b><small>${cross ? "Meilleure perf." : "Meilleur score"}</small>
              </div>
              <div class="box">
                <b>${fmt(avgVal)}</b><small>${cross ? "Perf. moyenne" : "Score moyen"}</small>
              </div>
              <div class="box"><b>${avgSpeed}s</b><small>Vitesse moyenne</small></div>
              <div class="box"><b>${accuracy}%</b><small>Précision</small></div>
              <div class="box"><b>${perfects}</b><small>Sans-faute</small></div>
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
                    >${Math.round(pctOf(gm))}% · ${gm.score} pts · ${modeLabel(gm.continent)} ·
                    ${d}</span
                  >
                </div>`;
              })}
            </div>
          `;

    return this.page(body);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-stats": GqStats;
  }
}
