// The top HUD as a Lit component: the title, the player/nav chips, and the live
// stat readouts. It subscribes to the game/HUD/session stores (see core/stores.ts)
// and re-renders itself; the nav chips emit a bubbling `gq-nav` event the app
// listens for. The two record readouts pulse via `pulse()` (a purely visual
// effect the game flow calls directly through engine/ui.ts).
import { css, html, LitElement, nothing } from "lit";
import { customElement, query, state } from "lit/decorators.js";
import { MultiStoreController } from "@nanostores/lit";
import { $game, $gameTick, $hud, $session } from "../core/stores.ts";

/** Where a nav chip points; carried in the `gq-nav` event detail. */
export type NavTarget = "player" | "rank" | "stats" | "options";

@customElement("gq-hud")
export class GqHud extends LitElement {
  // Re-render whenever the game (score/progress), the HUD readouts (records,
  // timer, label, active tab) or the account switcher change. $gameTick fires on
  // the turn loop's in-place mutations to the game (score, idx…).
  private stores = new MultiStoreController(this, [$game, $gameTick, $hud, $session]);
  @state() private menuOpen = false;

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
    h1 .logo {
      width: 34px;
      height: 34px;
      display: block;
      flex: none;
    }
    h1 span {
      color: var(--accent);
    }
    h1.home {
      cursor: pointer;
    }
    h1.home:hover span {
      color: var(--accent-soft);
    }
    h1.home:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
      border-radius: 4px;
    }
    .account {
      position: relative;
    }
    .account-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      z-index: 30;
      min-width: 220px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 6px;
      background: var(--panel-2);
      border: 1px solid var(--line);
      border-radius: 12px;
      box-shadow: 0 12px 34px rgba(0, 0, 0, 0.45);
    }
    .account-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .account-pick,
    .account-action {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 8px;
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
      background: transparent;
      color: var(--text);
      border: 0;
      border-radius: 8px;
      padding: 8px 10px;
    }
    .account-pick:hover,
    .account-action:hover {
      background: var(--line);
    }
    .account-pick .tick {
      margin-left: auto;
      color: var(--accent);
    }
    .account-remove {
      flex: none;
      width: 26px;
      height: 26px;
      font: inherit;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      background: transparent;
      color: var(--muted);
      border: 1px solid var(--line);
      border-radius: 8px;
    }
    .account-remove:hover {
      border-color: #e0575b;
      color: #e0575b;
    }
    .account-sep {
      width: 100%;
      border: 0;
      border-top: 1px solid var(--line);
      margin: 4px 0;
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
    /* Primary navigation as tabs: Menu / Classement / Stats / Options. The open
       page's tab is underlined in accent. */
    .nav-tabs {
      display: flex;
      align-items: stretch;
      gap: 4px;
    }
    .tab {
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      background: none;
      border: none;
      color: var(--muted);
      padding: 8px 6px;
      border-bottom: 2px solid transparent;
      transition:
        color 0.15s,
        border-color 0.15s;
    }
    .tab:hover {
      color: var(--text);
    }
    .tab.active {
      color: var(--text);
      border-bottom-color: var(--accent);
    }
    .tab:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
      border-radius: 4px;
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

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("click", this.onDocClick);
    document.addEventListener("keydown", this.onKeydown);
  }
  override disconnectedCallback(): void {
    document.removeEventListener("click", this.onDocClick);
    document.removeEventListener("keydown", this.onKeydown);
    super.disconnectedCallback();
  }

  // Close the account menu on an outside click or Escape.
  private onDocClick = (e: MouseEvent): void => {
    if (this.menuOpen && !e.composedPath().includes(this)) this.menuOpen = false;
  };
  private onKeydown = (e: KeyboardEvent): void => {
    if (this.menuOpen && e.key === "Escape") this.menuOpen = false;
  };

  private emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private nav(target: NavTarget): void {
    this.emit("gq-nav", target);
  }

  // Activate the "home" title with the keyboard (it's a role=link, not a button).
  private onHomeKey = (e: KeyboardEvent): void => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      this.emit("gq-home");
    }
  };

  private pickAccount(index: number): void {
    this.menuOpen = false;
    if (index !== $session.get().current) this.emit("gq-switch", index);
  }
  private removeAccount(e: Event, index: number): void {
    e.stopPropagation();
    this.menuOpen = false;
    this.emit("gq-remove", index);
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

  private renderAccountMenu() {
    const { accounts, current } = $session.get();
    return html`
      <div class="account-menu" role="menu">
        ${accounts.map(
          ({ login, index }) => html`
            <div class="account-row">
              <button class="account-pick" role="menuitem" @click=${() => this.pickAccount(index)}>
                <span class="avatar">👤</span><span>${login}</span>
                ${index === current ? html`<span class="tick">✓</span>` : nothing}
              </button>
              <button
                class="account-remove"
                title="Retirer ce compte de cet appareil"
                aria-label=${`Retirer ${login}`}
                @click=${(e: Event) => this.removeAccount(e, index)}
              >
                −
              </button>
            </div>
          `,
        )}
        <button
          class="account-action"
          @click=${() => {
            this.menuOpen = false;
            this.emit("gq-add-account");
          }}
        >
          ＋ Ajouter un compte
        </button>
        <hr class="account-sep" />
        <button
          class="account-action"
          @click=${() => {
            this.menuOpen = false;
            this.nav("player");
          }}
        >
          ⚙️ Gérer ce compte
        </button>
      </div>
    `;
  }

  override render() {
    const [game, , hud, session] = this.stores.values;
    // Logged out (login screen): show only the title.
    if (!session.login) {
      return html`<header>
        <h1>
          <img class="logo" src="/logo-mark.svg" alt="" aria-hidden="true" />
          Géo<span>Quizz</span>
        </h1>
      </header>`;
    }
    const progress = game
      ? `${Math.min(game.idx + 1, game.order.length)}/${game.order.length}`
      : "0/0";
    const score = game ? String(game.score) : "0";
    const { progressLabel, timer, best, bestAll, activeNav } = hud;
    return html`
      <header>
        <h1
          class="home"
          role="link"
          tabindex="0"
          title="Retour au menu"
          @click=${() => this.emit("gq-home")}
          @keydown=${this.onHomeKey}
        >
          <img class="logo" src="/logo-mark.svg" alt="" aria-hidden="true" />
          Géo<span>Quizz</span>
        </h1>
        <nav class="nav-tabs" role="tablist">
          <button
            class="tab ${activeNav === "menu" ? "active" : ""}"
            role="tab"
            aria-selected=${activeNav === "menu"}
            title="Choisir un mode de jeu"
            @click=${() => this.emit("gq-home")}
          >
            🎮 Jouer
          </button>
          <button
            class="tab ${activeNav === "rank" ? "active" : ""}"
            role="tab"
            aria-selected=${activeNav === "rank"}
            title="Scores et classements des joueurs"
            @click=${() => this.nav("rank")}
          >
            🏆 Classement
          </button>
          <button
            class="tab ${activeNav === "stats" ? "active" : ""}"
            role="tab"
            aria-selected=${activeNav === "stats"}
            title="Voir les statistiques"
            @click=${() => this.nav("stats")}
          >
            📊 Stats
          </button>
          <button
            class="tab ${activeNav === "options" ? "active" : ""}"
            role="tab"
            aria-selected=${activeNav === "options"}
            title="Options de jeu"
            @click=${() => this.nav("options")}
          >
            ⚙️ Options
          </button>
        </nav>
        <div class="stats">
          <div class="stat"><b>${progress}</b><small>${progressLabel}</small></div>
          <div class="stat"><b>${score}</b><small>Score</small></div>
          <div class="stat"><b>${timer}</b><small>Temps</small></div>
          <div class="stat"><b id="stat-best">${best || "—"}</b><small>🥇 Record perso</small></div>
          <div class="stat">
            <b id="stat-bestall">${bestAll || "—"}</b><small>🏆 Record global</small>
          </div>
        </div>
        <div class="account">
          <button
            class="chip"
            title="Changer de compte"
            aria-haspopup="menu"
            aria-expanded=${this.menuOpen}
            @click=${() => (this.menuOpen = !this.menuOpen)}
          >
            <span class="avatar">👤</span><span>${session.login}</span><span class="caret">▾</span>
          </button>
          ${this.menuOpen ? this.renderAccountMenu() : nothing}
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
