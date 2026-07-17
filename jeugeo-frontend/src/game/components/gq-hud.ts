// The top HUD as a Lit component: the title, the player/nav chips, and the live
// stat readouts. Game modules drive it through reactive properties (see hud.ts);
// the nav chips emit a bubbling `gq-nav` event the app listens for.
import { css, html, LitElement } from "lit";
import { customElement, property, query } from "lit/decorators.js";

/** Where a nav chip points; carried in the `gq-nav` event detail. */
export type NavTarget = "player" | "rank" | "stats" | "options";

@customElement("gq-hud")
export class GqHud extends LitElement {
  /** Current user's login, or null when logged out (HUD shows only the title). */
  @property() login: string | null = null;
  @property() progress = "0/0";
  @property() progressLabel = "Pays";
  @property() score = "0";
  @property() timer = "0s";
  @property() best = "—";
  @property() bestAll = "—";

  @query("#stat-best") private bestEl!: HTMLElement | null;
  @query("#stat-bestall") private bestAllEl!: HTMLElement | null;

  static override styles = css`
    header {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 12px 20px;
      background: rgba(8, 33, 40, 0.72);
      border-bottom: 1px solid var(--line);
      flex-wrap: wrap;
    }
    h1 {
      font-family: var(--serif);
      font-style: italic;
      font-weight: 600;
      font-size: 23px;
      margin: 0;
      letter-spacing: 0.2px;
      display: flex;
      align-items: center;
      gap: 9px;
    }
    h1::before {
      content: "✦";
      font-style: normal;
      color: var(--accent);
      font-size: 18px;
    }
    h1 span {
      color: var(--accent);
    }
    .player-bar {
      display: flex;
      gap: 8px;
    }
    .chip {
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 7px;
      background: var(--panel-2);
      color: var(--text);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 7px 13px;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .chip:hover {
      border-color: var(--accent);
      background: var(--line);
    }
    .chip .avatar {
      font-size: 14px;
    }
    .chip .caret {
      color: var(--muted);
      font-size: 11px;
    }
    .stats {
      display: flex;
      gap: 18px;
      margin-left: auto;
      flex-wrap: wrap;
      align-items: center;
    }
    .stat {
      display: flex;
      flex-direction: column;
      line-height: 1.1;
    }
    .stat b {
      font-family: var(--mono);
      font-size: 19px;
      font-weight: 600;
      letter-spacing: -0.5px;
    }
    .stat small {
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .record {
      animation: recordPulse 1s ease 3;
    }
    @keyframes recordPulse {
      0%,
      100% {
        color: var(--text);
      }
      50% {
        color: var(--accent);
        text-shadow: 0 0 12px var(--accent);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .record {
        animation: none;
      }
    }
  `;

  private nav(target: NavTarget): void {
    this.dispatchEvent(
      new CustomEvent("gq-nav", { detail: target, bubbles: true, composed: true }),
    );
  }

  /** Restart the pulse animation on a record readout when a new best is set. */
  pulse(which: "best" | "bestAll"): void {
    const el = which === "best" ? this.bestEl : this.bestAllEl;
    if (!el) return; // not rendered yet
    el.classList.remove("record");
    void el.offsetWidth; // reflow so the animation restarts
    el.classList.add("record");
  }

  /** Clear both record highlights (on a fresh game / menu). */
  clearPulses(): void {
    this.bestEl?.classList.remove("record");
    this.bestAllEl?.classList.remove("record");
  }

  override render() {
    // Logged out (login screen): show only the title.
    if (!this.login) {
      return html`<header>
        <h1>Géo<span>Quizz</span></h1>
      </header>`;
    }
    return html`
      <header>
        <h1>Géo<span>Quizz</span></h1>
        <div class="player-bar">
          <button class="chip" title="Mon compte" @click=${() => this.nav("player")}>
            <span class="avatar">👤</span><span>${this.login}</span><span class="caret">▾</span>
          </button>
          <button
            class="chip"
            title="Scores et classements des joueurs"
            @click=${() => this.nav("rank")}
          >
            🏆 Classement
          </button>
          <button class="chip" title="Voir les statistiques" @click=${() => this.nav("stats")}>
            📊 Stats
          </button>
          <button class="chip" title="Options de jeu" @click=${() => this.nav("options")}>
            ⚙️ Options
          </button>
        </div>
        <div class="stats">
          <div class="stat"><b>${this.progress}</b><small>${this.progressLabel}</small></div>
          <div class="stat"><b>${this.score}</b><small>Score</small></div>
          <div class="stat"><b>${this.timer}</b><small>Temps</small></div>
          <div class="stat"><b id="stat-best">${this.best}</b><small>🥇 Record perso</small></div>
          <div class="stat">
            <b id="stat-bestall">${this.bestAll}</b><small>🏆 Record global</small>
          </div>
        </div>
      </header>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-hud": GqHud;
  }
}
