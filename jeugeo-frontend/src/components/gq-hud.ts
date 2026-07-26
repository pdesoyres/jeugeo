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
    /* The title is the way home. */
    .home::part(control) {
      display: block;
    }
    .home:hover h1 span {
      color: var(--accent-soft);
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
    .account-pick {
      flex: 1;
    }
    .account-pick::part(control),
    .account-action::part(control) {
      display: flex;
      justify-content: flex-start;
      gap: 8px;
      font-size: 13px;
      text-align: left;
      color: var(--text);
      border-radius: 8px;
      padding: 8px 10px;
    }
    .account-pick:hover::part(control),
    .account-action:hover::part(control) {
      background: var(--line);
    }
    .account-pick .tick {
      margin-left: auto;
      color: var(--accent);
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
    /* Primary navigation: Menu / Classement / Stats / Options. Four links, the
       open page's underlined in accent — a tab strip in looks only. */
    .nav-tabs {
      display: flex;
      align-items: stretch;
      gap: 4px;
    }
    .tab::part(control) {
      font-size: 14px;
      font-weight: 600;
      gap: 6px;
      color: var(--muted);
      padding: 8px 6px;
      border-bottom: 2px solid transparent;
      transition:
        color 0.15s,
        border-color 0.15s;
    }
    .tab:hover::part(control) {
      color: var(--text);
    }
    .tab[current]::part(control) {
      color: var(--text);
      border-bottom-color: var(--accent);
    }
    .chip .avatar {
      font-size: 14px;
    }
    .chip .caret {
      color: var(--muted);
      font-size: 11px;
    }
    /* The spinner takes the caret's place: the chip keeps its width, and what it
       replaces is the one thing there is no point clicking mid-switch. */
    .chip gq-spinner {
      color: var(--accent);
      font-size: 13px;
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
