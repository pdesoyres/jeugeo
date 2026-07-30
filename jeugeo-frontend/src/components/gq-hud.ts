// The top HUD as a Lit component: the title, the player/nav chips, and the live
// stat readouts. It reads nothing and computes nothing — the shell hands it the
// session, the readouts (already formatted) and which nav tab is current.
// Everything that changes page is a link — the title, the primary nav, two of the
// profile menu's entries — so the app has nothing to wire for them; what is left
// emits an event (switching profile, signing out). A new personal/world best
// pulses its readout, which arrives as a token: a change is what replays an
// animation, so the same record twice still has to look different from here.
//
// Visually it is a band of kraft paper laid across the top of the table, and its
// lower edge is torn rather than ruled — `header::after` is that tear, a strip of
// the same paper clipped to `--gq-hud-tear`. It has to be a pseudo-element and
// not the header itself: a `clip-path` on the header would cut off the profile
// menu that hangs below it.
import { css, html, nothing, type PropertyValues } from "lit";
import { GqElement } from "../design-system/element.ts";
import { customElement, property, query, state } from "lit/decorators.js";
import { paths } from "../core/router.ts";
import { emit } from "../lib/dom.ts";
import { icon, iconStyles } from "../design-system/icons.ts";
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
export class GqHud extends GqElement {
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

  static override styles = [
    iconStyles,
    css`
      /* Level 3 — the header's own tokens: the kraft band and the tear along its
         lower edge, the title, the profile chip, the menu it opens, the tab strip
         and the readouts on the right. */
      :host {
        --gq-hud-bg: var(--gq-color-surface-header);
        --gq-hud-color: var(--gq-color-on-surface-header);
        --gq-hud-padding: var(--gq-space-md) var(--gq-space-5xl);
        --gq-hud-gap: var(--gq-space-2xl);
        /* The torn lower edge: how deep the tear runs, the shape of it, and the
           shadow it throws on the table. */
        --gq-hud-tear-depth: var(--gq-space-3);
        --gq-hud-tear: polygon(
          0 0,
          100% 0,
          100% 52%,
          92% 92%,
          84% 44%,
          76% 86%,
          68% 38%,
          60% 96%,
          50% 48%,
          41% 88%,
          33% 40%,
          25% 94%,
          17% 46%,
          9% 86%,
          0 50%
        );
        --gq-hud-tear-shadow: var(--gq-paper-drop-sm);

        --gq-hud-title-font: var(--gq-font-display);
        --gq-hud-title-font-size: var(--gq-font-size-title-lg);
        --gq-hud-title-accent: var(--gq-color-danger-ink);
        --gq-hud-title-accent-hover: var(--gq-color-accent-ink);
        --gq-hud-logo-size: var(--gq-space-7xl);

        --gq-hud-chip-bg: var(--gq-color-surface-sunken);
        --gq-hud-chip-bg-hover: var(--gq-color-accent-wash);
        --gq-hud-chip-color: var(--gq-color-text);
        --gq-hud-chip-border-color: var(--gq-color-border);
        --gq-hud-chip-border-color-hover: var(--gq-color-accent);
        --gq-hud-chip-radius: var(--gq-radius-full);
        --gq-hud-chip-padding: var(--gq-space-xs) var(--gq-space-2xl);
        --gq-hud-chip-font-size: var(--gq-font-size-body-lg);
        --gq-hud-chip-shadow: var(--gq-shadow-sm);
        --gq-hud-chip-shadow-hover: var(--gq-shadow-md);
        --gq-hud-chip-icon-color: var(--gq-color-info);

        --gq-hud-menu-bg: var(--gq-color-surface);
        --gq-hud-menu-color: var(--gq-color-on-surface);
        --gq-hud-menu-cut: var(--gq-paper-cut);
        --gq-hud-menu-shadow: var(--gq-paper-drop-md);
        --gq-hud-menu-padding: var(--gq-space-xs);
        --gq-hud-menu-offset: var(--gq-space-sm);
        --gq-hud-menu-min-width: 240px;
        --gq-hud-menu-item-radius: var(--gq-radius-xl);
        --gq-hud-menu-item-padding: var(--gq-space-xs) var(--gq-space-md);
        --gq-hud-menu-item-bg-hover: var(--gq-color-accent-wash);
        --gq-hud-menu-sep-color: var(--gq-color-border);

        --gq-hud-tab-color: var(--gq-color-text-muted);
        --gq-hud-tab-color-current: var(--gq-color-text);
        --gq-hud-tab-font: var(--gq-font-display);
        --gq-hud-tab-font-size: var(--gq-font-size-body-lg);
        --gq-hud-tab-padding: var(--gq-space-xs) var(--gq-space-md);
        --gq-hud-tab-radius: var(--gq-radius-full);
        --gq-hud-tab-bg-current: var(--gq-color-accent);
        --gq-hud-tab-bg-hover: var(--gq-color-accent-wash);

        --gq-hud-stat-font: var(--gq-font-numeric);
        --gq-hud-stat-font-size: var(--gq-font-size-title-md);
        --gq-hud-stat-color: var(--gq-color-text);
        --gq-hud-stat-label-color: var(--gq-color-text-muted);
        --gq-hud-stat-label-font-size: var(--gq-font-size-caption);
        --gq-hud-record-color: var(--gq-color-danger-ink);
        --gq-hud-record-scale: 1.12;
      }
      /* The band, and everything hanging off it (the tear along its lower edge,
         the profile menu), has to sit above the screen filling <main> — that
         overlay is a later sibling, so without this it paints over both. */
      :host {
        position: relative;
        z-index: var(--gq-z-menu);
      }
      header {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--gq-hud-gap);
        padding: var(--gq-hud-padding);
        background: var(--gq-hud-bg);
        color: var(--gq-hud-color);
        flex-wrap: wrap;
      }
      /* The torn lower edge of the band. Same paper, hanging below the header and
         clipped to the tear, with the shadow it throws on the table. */
      header::after {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        top: 100%;
        height: var(--gq-hud-tear-depth);
        background: var(--gq-hud-bg);
        clip-path: var(--gq-hud-tear);
        filter: var(--gq-hud-tear-shadow);
        pointer-events: none;
      }
      h1 {
        font-family: var(--gq-hud-title-font);
        font-weight: var(--gq-font-weight-semibold);
        font-size: var(--gq-hud-title-font-size);
        line-height: var(--gq-line-height-tight);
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
        clip-path: var(--gq-hud-menu-cut);
        filter: var(--gq-hud-menu-shadow);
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
        font-size: var(--gq-font-size-body-lg);
        font-weight: var(--gq-font-weight-semibold);
        text-align: left;
        color: var(--gq-hud-menu-color);
        border-radius: var(--gq-hud-menu-item-radius);
        padding: var(--gq-hud-menu-item-padding);
        transition: background var(--gq-transition) var(--gq-easing);
      }
      .account-pick:hover::part(control),
      .account-action:hover::part(control) {
        background: var(--gq-hud-menu-item-bg-hover);
      }
      .account-pick .tick {
        margin-left: auto;
        display: inline-flex;
        color: var(--gq-color-success-ink);
      }
      .account-sep {
        width: 100%;
        border: 0;
        border-top: var(--gq-border-width) solid var(--gq-hud-menu-sep-color);
        margin: var(--gq-space-2xs) 0;
      }
      .chip {
        font: inherit;
        font-size: var(--gq-hud-chip-font-size);
        font-weight: var(--gq-font-weight-bold);
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: var(--gq-space-xs);
        background: var(--gq-hud-chip-bg);
        color: var(--gq-hud-chip-color);
        border: var(--gq-border-width-emphasis) solid var(--gq-hud-chip-border-color);
        border-radius: var(--gq-hud-chip-radius);
        padding: var(--gq-hud-chip-padding);
        box-shadow: var(--gq-hud-chip-shadow);
        transition:
          border-color var(--gq-transition),
          background var(--gq-transition),
          transform var(--gq-transition-lift) var(--gq-easing-paper),
          box-shadow var(--gq-transition-lift) var(--gq-easing-paper);
      }
      .chip:hover {
        border-color: var(--gq-hud-chip-border-color-hover);
        background: var(--gq-hud-chip-bg-hover);
        transform: translateY(var(--gq-paper-rise));
        box-shadow: var(--gq-hud-chip-shadow-hover);
      }
      .chip:active {
        transform: translateY(var(--gq-paper-press));
        box-shadow: none;
      }
      .chip .avatar {
        display: inline-flex;
        color: var(--gq-hud-chip-icon-color);
        font-size: var(--gq-icon-size-lead);
      }
      /* Primary navigation: Jouer / Classement / Stats / Options. Four links; the
         open page's is a scrap of safran paper stuck over the band. */
      .nav-tabs {
        display: flex;
        align-items: stretch;
        flex-wrap: wrap;
        gap: var(--gq-space-2xs);
      }
      .tab::part(control) {
        font-family: var(--gq-hud-tab-font);
        font-size: var(--gq-hud-tab-font-size);
        font-weight: var(--gq-font-weight-semibold);
        gap: var(--gq-space-xs);
        color: var(--gq-hud-tab-color);
        padding: var(--gq-hud-tab-padding);
        border-radius: var(--gq-hud-tab-radius);
        transition:
          color var(--gq-transition),
          background var(--gq-transition);
      }
      .tab:hover::part(control) {
        color: var(--gq-hud-tab-color-current);
        background: var(--gq-hud-tab-bg-hover);
      }
      .tab[current]::part(control) {
        color: var(--gq-hud-tab-color-current);
        background: var(--gq-hud-tab-bg-current);
        box-shadow: var(--gq-shadow-sm);
      }
      /* The spinner takes the caret's place: the chip keeps its width, and what it
         replaces is the one thing there is no point clicking mid-switch. */
      .chip gq-spinner {
        color: var(--gq-color-accent-ink);
        font-size: var(--gq-font-size-body);
      }
      .stats {
        display: flex;
        gap: var(--gq-space-4xl);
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
        font-weight: var(--gq-font-weight-bold);
        color: var(--gq-hud-stat-color);
        letter-spacing: var(--gq-letter-spacing-tight);
        transition: transform var(--gq-transition) var(--gq-easing-paper);
      }
      .stat small {
        display: flex;
        align-items: center;
        gap: var(--gq-space-3xs);
        color: var(--gq-hud-stat-label-color);
        font-size: var(--gq-hud-stat-label-font-size);
        font-weight: var(--gq-font-weight-bold);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption);
      }
      /* A new record: the figure is stamped down twice, in red. */
      .record {
        animation: recordStamp var(--gq-duration-pulse) var(--gq-easing-paper) 3;
      }
      @keyframes recordStamp {
        0%,
        100% {
          color: var(--gq-hud-stat-color);
          transform: none;
        }
        45% {
          color: var(--gq-hud-record-color);
          transform: scale(var(--gq-hud-record-scale));
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .record {
          animation: none;
          color: var(--gq-hud-record-color);
        }
      }
      /* --gq-breakpoint-tablet; see the note in gq-page.ts on why this is a
         literal and not a var(). */
      @media (max-width: 900px) {
        :host {
          --gq-hud-padding: var(--gq-space-sm) var(--gq-space-2xl);
          --gq-hud-gap: var(--gq-space-lg);
          --gq-hud-stat-font-size: var(--gq-font-size-title-sm);
        }
        .stats {
          gap: var(--gq-space-2xl);
        }
      }
    `,
  ];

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
                ${icon("user")}<span>${name}</span>
                ${id === currentId
                  ? html`<span class="tick"
                      >${icon("check")}<span class="sr-only"> (profil actif)</span></span
                    >`
                  : nothing}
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
          ${icon("plus")} Nouveau profil
        </gq-button>
        <hr class="account-sep" />
        <gq-button
          class="account-action"
          control-role="menuitem"
          href=${paths.account}
          @click=${close}
        >
          ${icon("gear")} Mon compte
        </gq-button>
        <gq-button
          class="account-action"
          control-role="menuitem"
          @click=${() => {
            close();
            emit(this, "gq-logout");
          }}
        >
          ${icon("logout")} Se déconnecter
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
            ${icon("play")} Jouer
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.leaderboard("all")}
            ?current=${activeNav === "rank"}
            title="Scores et classements des joueurs"
          >
            ${icon("trophy")} Classement
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.stats("all")}
            ?current=${activeNav === "stats"}
            title="Voir les statistiques"
          >
            ${icon("chart")} Stats
          </gq-button>
          <gq-button
            class="tab"
            href=${paths.options}
            ?current=${activeNav === "options"}
            title="Options de jeu"
          >
            ${icon("gear")} Options
          </gq-button>
        </nav>
        <div class="stats">
          <div class="stat"><b>${progress}</b><small>${progressLabel}</small></div>
          <div class="stat"><b>${score}</b><small>Score</small></div>
          <div class="stat"><b>${timer}</b><small>Temps</small></div>
          <div class="stat">
            <b id="stat-best">${best || "—"}</b><small>${icon("medal")} Record perso</small>
          </div>
          <div class="stat">
            <b id="stat-bestall">${bestAll || "—"}</b><small>${icon("trophy")} Record global</small>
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
            <span class="avatar">${icon("user")}</span><span>${this.session.name}</span>${this.busy
              ? html`<gq-spinner></gq-spinner>`
              : icon("caret")}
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
