// Root screen host: owns the router that maps URLs to pages (deep linking +
// back/forward) and gates play behind authentication. The map, prompt and gate
// stay in light DOM outside this component; the overlay holding the pages is
// hidden during a game. On connect it loads the world data and the session, then
// resolves the current URL.
//
// The pages render inside this component's shadow root, so no stylesheet of the
// document reaches them: each one carries its own styles, and the only thing
// left here is the box they sit in.
import { Router } from "@lit-labs/router";
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";
import { loadWorldData } from "../data/data.ts";
import { renderPlayerChip, setActiveNav } from "../engine/ui.ts";
import { startGame } from "../engine/play.ts";
import { paths, navigate, setRouter } from "../core/router.ts";
import { hasProfile, isAuthed, loadSession, needsEmail } from "../core/session.ts";
import { enterMenuSurface, enterOverlaySurface } from "../engine/surface.ts";
import type { ActiveNav } from "../core/types.ts";
// The pages (registered as a side effect of importing them). They are the only
// components tied to the router, and the only reason this file names them.
import "../../pages/gq-menu.ts";
import "../../pages/gq-auth.ts";
import "../../pages/gq-claim-email.ts";
import "../../pages/gq-profiles.ts";
import "../../pages/gq-account.ts";
import "../../pages/gq-confirm.ts";
import "../../pages/gq-stats.ts";
import "../../pages/gq-options.ts";
import "../../pages/gq-leaderboard.ts";

/**
 * How far along the sign-in ladder we are. Playing requires all three rungs: an
 * account, an e-mail on it (pre-e-mail accounts have to claim one), and a profile
 * to play as.
 */
type Stage = "login" | "email" | "profile" | "ok";

@customElement("gq-app")
export class GqApp extends LitElement {
  static override styles = [
    base,
    css`
      .overlay {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        /* Left over from when these screens opened on top of the map: the map is
           now hidden while one shows, so this only deepens the page's own
           backdrop. */
        background: rgba(7, 26, 32, 0.84);
        backdrop-filter: blur(4px);
        z-index: 10;
        /* Scroll when a page (e.g. the full mode menu) is taller than the space
           available. The HUD top bar lives outside <main>, so it stays fixed.
           (No padding: the full-page screens position with inset:0 against this
           box.) */
        overflow-y: auto;
      }
      /* auto margins keep short pages centred yet let tall ones (the full mode
         menu) scroll fully into view — plain align-items:center would clip the
         overflowing top out of scroll reach. <gq-page> collapses here and fills
         the box through its own inset:0. */
      .overlay > * {
        margin: auto;
      }
      .loading {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--muted);
      }
    `,
  ];

  @state() private ready = false;
  @state() private error: string | null = null;
  @state() private inGame = false;

  private stage(): Stage {
    if (!isAuthed()) return "login";
    if (needsEmail()) return "email";
    if (!hasProfile()) return "profile";
    return "ok";
  }

  private static stagePath(stage: Stage): string {
    switch (stage) {
      case "login":
        return paths.login;
      case "email":
        return paths.claimEmail;
      case "profile":
        return paths.profiles;
      case "ok":
        return paths.menu;
    }
  }

  /**
   * Gate a route on the sign-in ladder: allow it at the listed stages, otherwise
   * send the visitor to the screen their current stage demands. Returns false if
   * it redirected.
   */
  private ensureStage(...allowed: Stage[]): boolean {
    const stage = this.stage();
    if (allowed.includes(stage)) return true;
    navigate(GqApp.stagePath(stage));
    return false;
  }

  // Enter side effects, guarded by auth where a session is required. They no-op
  // until `ready` so the router's initial auto-resolve (which fires before the
  // session is loaded) can't redirect and clobber the deep-linked URL; the real
  // resolve happens via goto() once data + session are in.
  private menuEnter = (): boolean => {
    if (!this.ready || !this.ensureStage("ok")) return false;
    enterMenuSurface();
    this.inGame = false;
    setActiveNav("menu");
    return true;
  };
  // The primary-nav tabs (Menu / Classement / Stats / Options) reflect the current
  // page: entering one of those overlay pages underlines its tab; other overlays
  // (account, login) clear the highlight.
  private overlayEnter =
    (section: ActiveNav | null = null) =>
    (): boolean => {
      if (!this.ready || !this.ensureStage("ok")) return false;
      enterOverlaySurface();
      this.inGame = false;
      setActiveNav(section);
      return true;
    };
  // The three sign-in screens: each only shows at its own rung of the ladder (the
  // picker doubles as "switch profile", so it also opens once everything is fine).
  private gateEnter =
    (...allowed: Stage[]) =>
    (): boolean => {
      if (!this.ready || !this.ensureStage(...allowed)) return false;
      enterOverlaySurface();
      this.inGame = false;
      setActiveNav(null);
      return true;
    };

  private router = new Router(this, [
    { path: paths.menu, enter: this.menuEnter, render: () => html`<gq-menu></gq-menu>` },
    {
      path: paths.login,
      enter: this.gateEnter("login"),
      render: () => html`<gq-auth></gq-auth>`,
    },
    {
      // Blocking: a pre-e-mail account has to claim an e-mail before playing.
      path: paths.claimEmail,
      enter: this.gateEnter("email"),
      render: () => html`<gq-claim-email></gq-claim-email>`,
    },
    {
      // "Qui joue ?" — mandatory when no profile is active, and reachable at any
      // time from the header to switch player.
      path: paths.profiles,
      enter: this.gateEnter("profile", "ok"),
      render: () => html`<gq-profiles></gq-profiles>`,
    },
    // "Mon compte" is one page with three tabs, one URL each.
    {
      path: paths.account,
      enter: this.overlayEnter(),
      render: () => html`<gq-account tab="profiles"></gq-account>`,
    },
    {
      path: paths.accountConnections,
      enter: this.overlayEnter(),
      render: () => html`<gq-account tab="connections"></gq-account>`,
    },
    {
      path: paths.accountDelete,
      enter: this.overlayEnter(),
      render: () => html`<gq-account tab="delete"></gq-account>`,
    },
    {
      // Step-up: reachable as soon as an account is signed in, including one that
      // still owes us an e-mail (linking an IdP is how it can settle that).
      path: paths.confirmIdentity,
      enter: this.gateEnter("email", "profile", "ok"),
      render: () => html`<gq-confirm></gq-confirm>`,
    },
    {
      path: paths.options,
      enter: this.overlayEnter("options"),
      render: () => html`<gq-options></gq-options>`,
    },
    {
      path: "/stats",
      enter: this.overlayEnter("stats"),
      render: () => html`<gq-stats mode="all"></gq-stats>`,
    },
    {
      path: "/stats/:mode",
      enter: this.overlayEnter("stats"),
      render: ({ mode }) => html`<gq-stats .mode=${decodeURIComponent(mode ?? "all")}></gq-stats>`,
    },
    {
      path: "/leaderboard",
      enter: this.overlayEnter("rank"),
      render: () => html`<gq-leaderboard mode="all"></gq-leaderboard>`,
    },
    {
      path: "/leaderboard/:mode",
      enter: this.overlayEnter("rank"),
      render: ({ mode }) =>
        html`<gq-leaderboard .mode=${decodeURIComponent(mode ?? "all")}></gq-leaderboard>`,
    },
    {
      path: "/play/:mode",
      enter: ({ mode }) => {
        if (!this.ready || !this.ensureStage("ok")) return false;
        this.inGame = true;
        setActiveNav(null);
        startGame(decodeURIComponent(mode ?? ""));
        return true;
      },
      render: () => nothing,
    },
    // Unknown URL: fall back to the menu shell (which itself guards auth).
    { path: "/*", enter: this.menuEnter, render: () => html`<gq-menu></gq-menu>` },
  ]);

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    setRouter(this.router);
    try {
      await loadWorldData();
    } catch (err: unknown) {
      this.error = err instanceof Error ? err.message : String(err);
      return;
    }
    await loadSession(); // sets the current user (or leaves it logged out)
    renderPlayerChip();
    this.ready = true;
    // Re-resolve the current URL now that data + session are available.
    await this.router.goto(location.pathname);
  }

  override render() {
    if (this.error)
      return html`<div class="loading">Erreur de chargement des données : ${this.error}</div>`;
    if (!this.ready) return html`<div class="loading">Chargement de la carte…</div>`;
    return html`
      <div class="overlay" style=${this.inGame ? "display:none" : ""}>${this.router.outlet()}</div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-app": GqApp;
  }
}
