// The top HUD as a Lit component: the title, the player/nav chips, and the live
// stat readouts. It reads nothing and computes nothing — the shell hands it the
// session, the readouts (already formatted) and which nav tab is current.
// Everything that changes page is a link — the title, the primary nav, two of the
// profile menu's entries — so the app has nothing to wire for them; what is left
// emits an event (switching profile, signing out). A new personal/world best
// pulses its readout, which arrives as a token: a change is what replays an
// animation, so the same record twice still has to look different from here.
import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { paths } from "../core/router.ts";
import { emit } from "../lib/dom.ts";
import {
  EMPTY_STATS,
  type ActiveNav,
  type HudStats,
  type Pulse,
  type SessionView,
} from "../core/types.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-spinner.ts";

@customElement("gq-hud")
export class GqHud extends LitElement {
  /** Who is playing, and who else could (the profile switcher). */
  @property({ attribute: false }) session: SessionView = {
    name: null,
    profiles: [],
    currentId: null,
  };
  /** The readouts, formatted: progress, score, timer, records. */
  @property({ attribute: false }) stats: HudStats = EMPTY_STATS;
  /** Which primary-nav tab is the current page (underlined), if any. */
  @property({ attribute: false }) activeNav: ActiveNav | null = null;
  /** Pulse a record readout; null clears whatever is running. */
  @property({ attribute: false }) pulse: Pulse<"best" | "bestAll"> | null = null;
  /**
   * The shell is waiting on the server for something started here: switching
   * profile, signing out. Both leave through the menu closing, so the chip is what
   * says it — see <gq-app>.
   */
  @property({ type: Boolean }) busy = false;

  @state() private menuOpen = false;

  @query("#stat-best") private bestEl!: HTMLElement | null;
  @query("#stat-bestall") private bestAllEl!: HTMLElement | null;

  static override styles = css`
    /* Level 3 — the header's own tokens: the bar, the title, the profile chip,
       the menu it opens, the tab strip and the two readouts on the right. */
    :host {
      --gq-hud-bg: var(--gq-color-surface-header);
      --gq-hud-border-color: var(--gq-color-border);
      --gq-hud-padding: var(--gq-space-lg) var(--gq-space-4xl);
      --gq-hud-gap: var(--gq-space-2xl);

      --gq-hud-title-font: var(--gq-font-display);
      --gq-hud-title-font-size: var(--gq-font-size-title-lg);
      --gq-hud-title-accent: var(--gq-color-accent);
      --gq-hud-title-accent-hover: var(--gq-color-accent-hover);
      --gq-hud-logo-size: var(--gq-space-7xl);

      --gq-hud-chip-bg: var(--gq-color-surface-raised);
      --gq-hud-chip-bg-hover: var(--gq-color-border);
      --gq-hud-chip-color: var(--gq-color-text);
      --gq-hud-chip-border-color: var(--gq-color-border);
      --gq-hud-chip-border-color-hover: var(--gq-color-accent);
      --gq-hud-chip-radius: var(--gq-radius-full);
      --gq-hud-chip-padding: var(--gq-space-sm) var(--gq-space-lg);
      --gq-hud-chip-font-size: var(--gq-font-size-body);

      --gq-hud-menu-bg: var(--gq-color-surface-raised);
      --gq-hud-menu-border-color: var(--gq-color-border);
      --gq-hud-menu-radius: var(--gq-radius-3xl);
      --gq-hud-menu-padding: var(--gq-space-xs);
      --gq-hud-menu-offset: var(--gq-space-xs);
      --gq-hud-menu-min-width: 220px;
      --gq-hud-menu-shadow: var(--gq-shadow-md);
      --gq-hud-menu-item-radius: var(--gq-radius-xl);
      --gq-hud-menu-item-padding: var(--gq-space-sm) var(--gq-space-md);
      --gq-hud-menu-item-bg-hover: var(--gq-color-border);

      --gq-hud-tab-color: var(--gq-color-text-muted);
      --gq-hud-tab-color-current: var(--gq-color-text);
      --gq-hud-tab-font-size: var(--gq-font-size-body-lg);
      --gq-hud-tab-padding: var(--gq-space-sm) var(--gq-space-xs);
      --gq-hud-tab-underline-color: var(--gq-color-accent);

      --gq-hud-stat-font: var(--gq-font-numeric);
      --gq-hud-stat-font-size: var(--gq-font-size-title-sm);
      --gq-hud-stat-label-color: var(--gq-color-text-muted);
      --gq-hud-stat-label-font-size: var(--gq-font-size-caption);
      --gq-hud-record-color: var(--gq-color-accent);
      --gq-hud-record-glow: 0 0 var(--gq-space-lg) var(--gq-color-accent);
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--gq-hud-gap);
      padding: var(--gq-hud-padding);
      background: var(--gq-hud-bg);
      border-bottom: var(--gq-border-width) solid var(--gq-hud-border-color);
      flex-wrap: wrap;
    }
    h1 {
      font-family: var(--gq-hud-title-font);
      font-style: italic;
      font-weight: var(--gq-font-weight-semibold);
      font-size: var(--gq-hud-title-font-size);
      margin: 0;
      letter-spacing: var(--gq-letter-spacing-title);
      display: flex;
      align-items: center;
      gap: var(--gq-space-md);
    }
    h1 .logo {
      width: var(--gq-hud-logo-size);
      height: var(--gq-hud-logo-size);
      display: block;
      flex: none;
    }
    h1 span {
      color: var(--gq-hud-title-accent);
    }
    /* The title is the way home. */
    .home::part(control) {
      display: block;
    }
    .home:hover h1 span {
      color: var(--gq-hud-title-accent-hover);
    }
    .account {
      position: relative;
    }
    .account-menu {
      position: absolute;
      top: calc(100% + var(--gq-hud-menu-offset));
      right: 0;
      z-index: var(--gq-z-menu);
      min-width: var(--gq-hud-menu-min-width);
      display: flex;
      flex-direction: column;
      gap: var(--gq-space-3xs);
      padding: var(--gq-hud-menu-padding);
      background: var(--gq-hud-menu-bg);
      border: var(--gq-border-width) solid var(--gq-hud-menu-border-color);
      border-radius: var(--gq-hud-menu-radius);
      box-shadow: var(--gq-hud-menu-shadow);
    }
    .account-row {
      display: flex;
      align-items: center;
      gap: var(--gq-space-xs);
    }
    .account-pick {
      flex: 1;
    }
    .account-pick::part(control),
    .account-action::part(control) {
      display: flex;
      justify-content: flex-start;
      gap: var(--gq-space-sm);
      font-size: var(--gq-font-size-body);
      text-align: left;
      color: var(--gq-color-text);
      border-radius: var(--gq-hud-menu-item-radius);
      padding: var(--gq-hud-menu-item-padding);
    }
    .account-pick:hover::part(control),
    .account-action:hover::part(control) {
      background: var(--gq-hud-menu-item-bg-hover);
    }
    .account-pick .tick {
      margin-left: auto;
      color: var(--gq-color-accent);
    }
    .account-sep {
      width: 100%;
      border: 0;
      border-top: var(--gq-border-width) solid var(--gq-hud-menu-border-color);
      margin: var(--gq-space-2xs) 0;
    }
    .chip {
      font: inherit;
      font-size: var(--gq-hud-chip-font-size);
      font-weight: var(--gq-font-weight-semibold);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: var(--gq-space-xs);
      background: var(--gq-hud-chip-bg);
      color: var(--gq-hud-chip-color);
      border: var(--gq-border-width) solid var(--gq-hud-chip-border-color);
      border-radius: var(--gq-hud-chip-radius);
      padding: var(--gq-hud-chip-padding);
      transition:
        border-color var(--gq-transition),
        background var(--gq-transition);
    }
    .chip:hover {
      border-color: var(--gq-hud-chip-border-color-hover);
      background: var(--gq-hud-chip-bg-hover);
    }
    /* Primary navigation: Menu / Classement / Stats / Options. Four links, the
       open page's underlined in accent — a tab strip in looks only. */
    .nav-tabs {
      display: flex;
      align-items: stretch;
      gap: var(--gq-space-2xs);
    }
    .tab::part(control) {
      font-size: var(--gq-hud-tab-font-size);
      font-weight: var(--gq-font-weight-semibold);
      gap: var(--gq-space-xs);
      color: var(--gq-hud-tab-color);
      padding: var(--gq-hud-tab-padding);
      border-bottom: var(--gq-border-width-emphasis) solid transparent;
      transition:
        color var(--gq-transition),
        border-color var(--gq-transition);
    }
    .tab:hover::part(control) {
      color: var(--gq-hud-tab-color-current);
    }
    .tab[current]::part(control) {
      color: var(--gq-hud-tab-color-current);
      border-bottom-color: var(--gq-hud-tab-underline-color);
    }
    .chip .avatar {
      font-size: var(--gq-font-size-body-lg);
    }
    .chip .caret {
      color: var(--gq-color-text-muted);
      font-size: var(--gq-font-size-caption);
    }
    /* The spinner takes the caret's place: the chip keeps its width, and what it
       replaces is the one thing there is no point clicking mid-switch. */
    .chip gq-spinner {
      color: var(--gq-color-accent);
      font-size: var(--gq-font-size-body);
    }
    .stats {
      display: flex;
      gap: var(--gq-space-3xl);
      margin-left: auto;
      flex-wrap: wrap;
      align-items: center;
    }
    .stat {
      display: flex;
      flex-direction: column;
      line-height: var(--gq-line-height-tight);
    }
    .stat b {
      font-family: var(--gq-hud-stat-font);
      font-size: var(--gq-hud-stat-font-size);
      font-weight: var(--gq-font-weight-semibold);
      letter-spacing: var(--gq-letter-spacing-tight);
    }
    .stat small {
      color: var(--gq-hud-stat-label-color);
      font-size: var(--gq-hud-stat-label-font-size);
      text-transform: uppercase;
      letter-spacing: var(--gq-letter-spacing-caption);
    }
    .record {
      animation: recordPulse 1s var(--gq-easing) 3;
    }
    @keyframes recordPulse {
      0%,
      100% {
        color: var(--gq-color-text);
      }
      50% {
        color: var(--gq-hud-record-color);
        text-shadow: var(--gq-hud-record-glow);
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

  // Close the profile menu on an outside click or Escape.
  private onDocClick = (e: MouseEvent): void => {
    if (this.menuOpen && !e.composedPath().includes(this)) this.menuOpen = false;
  };
  private onKeydown = (e: KeyboardEvent): void => {
    if (this.menuOpen && e.key === "Escape") this.menuOpen = false;
  };

  private pickProfile(id: string): void {
    this.menuOpen = false;
    if (id !== this.session.currentId) emit(this, "gq-switch", id);
  }

  // A new token restarts the pulse on a record readout; null clears both (a
  // fresh game, or back to the menu).
  protected override updated(changed: PropertyValues<this>): void {
    if (!changed.has("pulse")) return;
    this.bestEl?.classList.remove("record");
    this.bestAllEl?.classList.remove("record");
    if (!this.pulse) return;
    const el = this.pulse.value === "best" ? this.bestEl : this.bestAllEl;
    if (!el) return; // the readouts only exist once somebody is playing
    void el.offsetWidth; // reflow so the animation restarts
    el.classList.add("record");
  }

  /** The profiles of the signed-in account: pick who plays, or manage the account.
   *  Its entries are `menuitem`s of the menu, links or buttons underneath. */
  private renderProfileMenu() {
    const { profiles, currentId } = this.session;
    const close = (): void => void (this.menuOpen = false);
    return html`
      <div class="account-menu" role="menu">
        ${profiles.map(
          ({ id, name }) => html`
            <div class="account-row">
              <gq-button
                class="account-pick"
                control-role="menuitem"
                @click=${() => this.pickProfile(id)}
              >
                <span class="avatar">👤</span><span>${name}</span>
                ${id === currentId ? html`<span class="tick">✓</span>` : nothing}
              </gq-button>
            </div>
          `,
        )}
        <gq-button
          class="account-action"
          control-role="menuitem"
          href=${paths.accountNewProfile}
          @click=${close}
        >
          ＋ Nouveau profil
        </gq-button>
        <hr class="account-sep" />
        <gq-button
          class="account-action"
          control-role="menuitem"
          href=${paths.account}
          @click=${close}
        >
          ⚙️ Mon compte
        </gq-button>
        <gq-button
          class="account-action"
          control-role="menuitem"
          @click=${() => {
            close();
            emit(this, "gq-logout");
          }}
        >
          🚪 Se déconnecter
        </gq-button>
      </div>
    `;
  }

  override render() {
    // No profile playing (login / claim-email / profile picker): only the title.
    if (!this.session.name) {
      return html`<header>
        <h1>
          <img class="logo" src="/logo-mark.svg" alt="" aria-hidden="true" />
          Géo<span>Quizz</span>
        </h1>
      </header>`;
    }
    const { progress, progressLabel, score, timer, best, bestAll } = this.stats;
    const activeNav = this.activeNav;
    return html`
      <header>
        <gq-button class="home" href=${paths.menu} title="Retour au menu">
          <h1>
            <img class="logo" src="/logo-mark.svg" alt="" aria-hidden="true" />
            Géo<span>Quizz</span>
          </h1>
        </gq-button>
        <nav class="nav-tabs" aria-label="Navigation principale">
          <gq-button
            class="tab"
            href=${paths.menu}
            ?current=${activeNav === "menu"}
            title="Choisir un mode de jeu"
          >
            🎮 Jouer
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.leaderboard("all")}
            ?current=${activeNav === "rank"}
            title="Scores et classements des joueurs"
          >
            🏆 Classement
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.stats("all")}
            ?current=${activeNav === "stats"}
            title="Voir les statistiques"
          >
            📊 Stats
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.options}
            ?current=${activeNav === "options"}
            title="Options de jeu"
          >
            ⚙️ Options
          </gq-button>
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
          <!-- Native: this one opens the menu below it, and aria-expanded has to
               sit on the button itself, not on a wrapper around it. -->
          <button
            class="chip"
            title="Changer de profil"
            aria-haspopup="menu"
            aria-expanded=${this.menuOpen}
            aria-busy=${this.busy}
            @click=${() => (this.menuOpen = !this.menuOpen)}
          >
            <span class="avatar">👤</span><span>${this.session.name}</span>${this.busy
              ? html`<gq-spinner></gq-spinner>`
              : html`<span class="caret">▾</span>`}
          </button>
          ${this.menuOpen ? this.renderProfileMenu() : nothing}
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
