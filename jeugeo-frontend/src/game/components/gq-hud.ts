// The top HUD as a Lit component: the title, the player/nav chips, and the live
// stat readouts. Game modules drive it through reactive properties (see engine/ui.ts);
// the nav chips emit a bubbling `gq-nav` event the app listens for.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";

/** Where a nav chip points; carried in the `gq-nav` event detail. */
export type NavTarget = "player" | "rank" | "stats" | "options";

/** Which primary-nav tab is the current page (the underlined one), or null. */
export type ActiveNav = "menu" | "rank" | "stats" | "options";

/** One row of the account switcher: a login and its index in the session (for switch/remove). */
export interface AccountEntry {
  login: string;
  index: number;
}

@customElement("gq-hud")
export class GqHud extends LitElement {
  /** Current user's login, or null when logged out (HUD shows only the title). */
  @property() login: string | null = null;
  /** Accounts logged in on this device (for the switcher), pre-sorted for display. */
  @property({ attribute: false }) accounts: AccountEntry[] = [];
  /** Index of the active account (matches an {@link AccountEntry.index}). */
  @property({ type: Number }) current = -1;
  /** Which primary-nav tab is highlighted (the open page), or null. */
  @property() activeNav: ActiveNav | null = null;
  @state() private menuOpen = false;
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
    if (index !== this.current) this.emit("gq-switch", index);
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
    return html`
      <div class="account-menu" role="menu">
        ${this.accounts.map(
          ({ login, index }) => html`
            <div class="account-row">
              <button class="account-pick" role="menuitem" @click=${() => this.pickAccount(index)}>
                <span class="avatar">👤</span><span>${login}</span>
                ${index === this.current ? html`<span class="tick">✓</span>` : nothing}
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
    // Logged out (login screen): show only the title.
    if (!this.login) {
      return html`<header>
        <h1>Géo<span>Quizz</span></h1>
      </header>`;
    }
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
          Géo<span>Quizz</span>
        </h1>
        <nav class="nav-tabs" role="tablist">
          <button
            class="tab ${this.activeNav === "menu" ? "active" : ""}"
            role="tab"
            aria-selected=${this.activeNav === "menu"}
            title="Choisir un mode de jeu"
            @click=${() => this.emit("gq-home")}
          >
            🎮 Jouer
          </button>
          <button
            class="tab ${this.activeNav === "rank" ? "active" : ""}"
            role="tab"
            aria-selected=${this.activeNav === "rank"}
            title="Scores et classements des joueurs"
            @click=${() => this.nav("rank")}
          >
            🏆 Classement
          </button>
          <button
            class="tab ${this.activeNav === "stats" ? "active" : ""}"
            role="tab"
            aria-selected=${this.activeNav === "stats"}
            title="Voir les statistiques"
            @click=${() => this.nav("stats")}
          >
            📊 Stats
          </button>
          <button
            class="tab ${this.activeNav === "options" ? "active" : ""}"
            role="tab"
            aria-selected=${this.activeNav === "options"}
            title="Options de jeu"
            @click=${() => this.nav("options")}
          >
            ⚙️ Options
          </button>
        </nav>
        <div class="stats">
          <div class="stat"><b>${this.progress}</b><small>${this.progressLabel}</small></div>
          <div class="stat"><b>${this.score}</b><small>Score</small></div>
          <div class="stat"><b>${this.timer}</b><small>Temps</small></div>
          <div class="stat"><b id="stat-best">${this.best}</b><small>🥇 Record perso</small></div>
          <div class="stat">
            <b id="stat-bestall">${this.bestAll}</b><small>🏆 Record global</small>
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
            <span class="avatar">👤</span><span>${this.login}</span><span class="caret">▾</span>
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
