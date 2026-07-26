// The app shell: the frame every screen sits in. It owns the router that maps
// URLs to pages (deep linking + back/forward), gates play behind authentication,
// and holds the two things that outlive a page — the header and the session it
// shows. The map stays in light DOM (d3 owns it) and is slotted into the <main>
// below, so the pages can draw over it without ever reaching for it.
//
// This and the pages are the only place state is *held*: everything below them
// takes properties and answers with events. The header is the clearest case —
// what it shows during a game is produced three layers down, and comes up as
// `gq-stats` / `gq-record` from the play page rather than being written anywhere.
//
// The pages render inside this component's shadow root, so no stylesheet of the
// document reaches them: each one carries its own styles, and the only thing
// left here is the box they sit in.
import { Router } from "@lit-labs/router";
import { css, html, LitElement } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { loadWorldData } from "../game/data/data.ts";
import { MODES, modeGroup } from "../game/data/modes.ts";
import { paths, navigate, reloadRoute, setRouter } from "../core/router.ts";
import {
  currentProfile,
  hasProfile,
  isAuthed,
  loadSession,
  logout,
  needsEmail,
  profileList,
  selectProfile,
} from "../core/session.ts";
import {
  EMPTY_STATS,
  type ActiveNav,
  type HudStats,
  type Pulse,
  type SessionView,
} from "../core/types.ts";
import "./gq-hud.ts";
// The pages (registered as a side effect of importing them). They are the only
// components tied to the router, and the only reason this file names them.
import "../pages/gq-menu.ts";
import "../pages/gq-auth.ts";
import "../pages/gq-claim-email.ts";
import "../pages/gq-profiles.ts";
import "../pages/gq-account.ts";
import "../pages/gq-confirm.ts";
import "../pages/gq-stats.ts";
import "../pages/gq-options.ts";
import "../pages/gq-leaderboard.ts";
import "../pages/gq-play.ts";

/**
 * How far along the sign-in ladder we are. Playing requires all three rungs: an
 * account, an e-mail on it (pre-e-mail accounts have to claim one), and a profile
 * to play as.
 */
type Stage = "login" | "email" | "profile" | "ok";

/**
 * The mode key a route's parameters spell out. A key is `<groupe>/<mode>`, and
 * the URL carries it as the two path segments of the same name — one of which
 * may be missing, which is how a group names itself.
 */
function modeKey(params: { group?: string; mode?: string }): string {
  return [params.group, params.mode].filter(Boolean).join("/");
}

@customElement("gq-app")
export class GqApp extends LitElement {
  static override styles = [
    base,
    css`
      /* The app is the page: a full-height column, header then map. */
      :host {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
      }
      main {
        flex: 1;
        position: relative;
        overflow: hidden;
      }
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

  // What the header shows. The session is this component's own reading of
  // core/session.ts; the readouts are whatever the play page last announced.
  @state() private session: SessionView = { name: null, profiles: [], currentId: null };
  @state() private stats: HudStats = EMPTY_STATS;
  @state() private activeNav: ActiveNav | null = null;
  @state() private pulse: Pulse<"best" | "bestAll"> | null = null;
  private pulses = 0;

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
    this.inGame = false;
    this.activeNav = "menu";
    // Back at the start: the readouts of the game just played go away.
    this.stats = EMPTY_STATS;
    this.pulse = null;
    return true;
  };
  // The primary-nav tabs (Menu / Classement / Stats / Options) reflect the current
  // page: entering one of those overlay pages underlines its tab; other overlays
  // (account, login) clear the highlight.
  private overlayEnter =
    (section: ActiveNav | null = null) =>
    (): boolean => {
      if (!this.ready || !this.ensureStage("ok")) return false;
      this.inGame = false;
      this.activeNav = section;
      return true;
    };
  // The three sign-in screens: each only shows at its own rung of the ladder (the
  // picker doubles as "switch profile", so it also opens once everything is fine).
  private gateEnter =
    (...allowed: Stage[]) =>
    (): boolean => {
      if (!this.ready || !this.ensureStage(...allowed)) return false;
      this.inGame = false;
      this.activeNav = null;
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
    // Stats and leaderboard both take a mode key, and a mode key is two path
    // segments (`capitales/europe`) — or one, naming the whole group. The
    // two-segment route comes first: URLPattern matches in the order listed.
    {
      path: "/stats",
      enter: this.overlayEnter("stats"),
      render: () => html`<gq-stats mode="all"></gq-stats>`,
    },
    {
      path: "/stats/:group/:mode",
      enter: this.overlayEnter("stats"),
      render: (p) => html`<gq-stats .mode=${modeKey(p)}></gq-stats>`,
    },
    {
      path: "/stats/:group",
      enter: this.overlayEnter("stats"),
      render: (p) => html`<gq-stats .mode=${modeKey(p)}></gq-stats>`,
    },
    {
      path: "/leaderboard",
      enter: this.overlayEnter("rank"),
      render: () => html`<gq-leaderboard mode="all"></gq-leaderboard>`,
    },
    {
      path: "/leaderboard/:group/:mode",
      enter: this.overlayEnter("rank"),
      render: (p) => html`<gq-leaderboard .mode=${modeKey(p)}></gq-leaderboard>`,
    },
    {
      path: "/leaderboard/:group",
      enter: this.overlayEnter("rank"),
      render: (p) => html`<gq-leaderboard .mode=${modeKey(p)}></gq-leaderboard>`,
    },
    {
      // The game surface: <gq-play> takes it from here, over the bare map.
      path: "/play/:group/:mode",
      enter: (p): boolean => {
        if (!this.ready || !this.ensureStage("ok")) return false;
        // A URL naming a mode that does not exist has nothing to play: fall back
        // to its group's card, or to the whole menu.
        if (!MODES[modeKey(p)]) {
          navigate(modeGroup(p.group ?? "") ? paths.play(p.group!) : paths.menu);
          return false;
        }
        this.inGame = true;
        this.activeNav = null;
        return true;
      },
      render: (p) => html`<gq-play .mode=${modeKey(p)}></gq-play>`,
    },
    {
      // One segment names a group, not a mode: the menu, narrowed to its card.
      path: "/play/:group",
      enter: this.menuEnter,
      render: ({ group }) => html`<gq-menu group=${group ?? ""}></gq-menu>`,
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
    this.readSession();
    this.ready = true;
    // Re-resolve the current URL now that data + session are available.
    await this.router.goto(location.pathname);
  }

  /** Mirror core/session.ts into what the header shows. */
  private readSession(): void {
    const active = currentProfile();
    const profiles = profileList()
      .map((p) => ({ id: p.id, name: p.name }))
      .sort((x, y) => x.name.localeCompare(y.name, "fr", { sensitivity: "base" }));
    this.session = { name: active?.name ?? null, profiles, currentId: active?.id ?? null };
  }

  // A page changed the session (signed in, created/renamed/deleted a profile).
  private onSessionChanged = (): void => this.readSession();

  // Switching player: re-resolve the menu so its options-dependent copy reflects
  // the profile now playing.
  private onSwitch = (e: CustomEvent<string>): void => {
    void (async () => {
      await selectProfile(e.detail);
      this.readSession();
      if (location.pathname === paths.menu) reloadRoute();
      else navigate(paths.menu);
    })();
  };

  // Signing out lives here only: the account page has no way out of the session.
  private onLogout = (): void => {
    void (async () => {
      await logout();
      this.readSession();
      navigate(paths.login);
    })();
  };

  private onStats = (e: CustomEvent<Partial<HudStats>>): void => {
    this.stats = { ...this.stats, ...e.detail };
  };

  private onRecord = (e: CustomEvent<"best" | "bestAll">): void => {
    this.pulse = { value: e.detail, n: ++this.pulses };
  };

  /** What fills the map's box: a page, the game surface, or a loading line. */
  private body() {
    if (this.error)
      return html`<div class="loading">Erreur de chargement des données : ${this.error}</div>`;
    if (!this.ready) return html`<div class="loading">Chargement de la carte…</div>`;
    // The game draws over the map; every other screen hides it behind a backdrop.
    if (this.inGame) return this.router.outlet();
    return html`<div class="overlay">${this.router.outlet()}</div>`;
  }

  override render() {
    return html`
      <gq-hud
        .session=${this.session}
        .stats=${this.stats}
        .activeNav=${this.activeNav}
        .pulse=${this.pulse}
        @gq-switch=${this.onSwitch}
        @gq-logout=${this.onLogout}
      ></gq-hud>
      <main
        @gq-session-changed=${this.onSessionChanged}
        @gq-stats=${this.onStats}
        @gq-record=${this.onRecord}
      >
        <slot></slot>
        ${this.body()}
      </main>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-app": GqApp;
  }
}
