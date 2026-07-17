// Root overlay host: owns the router that maps URLs to overlay screens (deep
// linking + back/forward). The map, prompt and gate stay in light DOM outside
// this component; the overlay is hidden during a game. Data is loaded on connect,
// then the current URL is (re)resolved so a deep-linked game has its data.
import { Router } from "@lit-labs/router";
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { loadWorldData } from "../data.ts";
import { startGame } from "../play.ts";
import { paths, setRouter } from "../router.ts";
import { enterMenuSurface, enterOverlaySurface } from "../surface.ts";
import { GqScreen } from "./gq-screen.ts";
// Screen components (registered as a side effect of importing them).
import "./gq-menu.ts";
import "./gq-players.ts";
import "./gq-stats.ts";
import "./gq-options.ts";
import "./gq-leaderboard.ts";

@customElement("gq-app")
export class GqApp extends GqScreen {
  @state() private ready = false;
  @state() private error: string | null = null;
  @state() private inGame = false;

  // Shared enter side effect for the overlay screens: hide the game surface.
  private overlayEnter = (): boolean => {
    enterOverlaySurface();
    this.inGame = false;
    return true;
  };

  private menuEnter = (): boolean => {
    enterMenuSurface();
    this.inGame = false;
    return true;
  };

  private router = new Router(this, [
    { path: paths.menu, enter: this.menuEnter, render: () => html`<gq-menu></gq-menu>` },
    {
      path: paths.players,
      enter: this.overlayEnter,
      render: () => html`<gq-players></gq-players>`,
    },
    { path: "/options", enter: this.overlayEnter, render: () => html`<gq-options></gq-options>` },
    {
      path: "/stats",
      enter: this.overlayEnter,
      render: () => html`<gq-stats mode="all"></gq-stats>`,
    },
    {
      path: "/stats/:mode",
      enter: this.overlayEnter,
      render: ({ mode }) => html`<gq-stats .mode=${decodeURIComponent(mode ?? "all")}></gq-stats>`,
    },
    {
      path: "/classement",
      enter: this.overlayEnter,
      render: () => html`<gq-leaderboard mode="all"></gq-leaderboard>`,
    },
    {
      path: "/classement/:mode",
      enter: this.overlayEnter,
      render: ({ mode }) =>
        html`<gq-leaderboard .mode=${decodeURIComponent(mode ?? "all")}></gq-leaderboard>`,
    },
    {
      path: "/jouer/:mode",
      enter: ({ mode }) => {
        this.inGame = true;
        startGame(decodeURIComponent(mode ?? ""));
        return true;
      },
      render: () => nothing,
    },
    // Unknown URL: fall back to the menu shell.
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
    this.ready = true;
    // Re-resolve the current URL now that the data is available (so a deep-linked
    // game — /jouer/:mode loaded directly — actually starts).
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
