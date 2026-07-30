// The game itself, as a page. It owns the surface drawn over the map: the
// question card, the end recap, the start gate and the action bar — none of
// which hold anything of their own. This is the one place where game logic and
// components meet: the engine announces (engine/events.ts), this page holds what
// it announced, and hands it down as properties; what the components answer back
// (start the countdown, replay) comes up as events and is passed to the engine.
//
// The header is the shell's, not this page's: the readouts a game produces are
// forwarded up (`gq-stats`, `gq-record`) rather than written anywhere.
//
// The map underneath is d3's, in light DOM, so this host is see-through: only
// the cards it draws take clicks.
import { css, html, nothing, type PropertyValues } from "lit";
import { GqElement } from "../design-system/element.ts";
import { customElement, property, state } from "lit/decorators.js";
import { ctx } from "../game/core/context.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import { onEngine, type EngineEvent } from "../game/engine/events.ts";
import { leaveGame, runCountdown, startGame } from "../game/engine/play.ts";
import { drawMap, placeCapital } from "../game/engine/map.ts";
import { drawPlaceMap } from "../game/engine/place.ts";
import { EMPTY_PROMPT, type Cards, type PromptView, type RecapData } from "../game/core/types.ts";
import type { Pulse } from "../core/types.ts";
import "../game/components/gq-prompt.ts";
import "../game/components/gq-recap.ts";
import "../game/components/gq-gate.ts";
import "../game/components/gq-toolbar.ts";

@customElement("gq-play")
export class GqPlay extends GqElement {
  /** The mode key from the URL. Setting another one starts that game. */
  @property() mode = "";

  @state() private cards: Cards = "none";
  @state() private prompt: PromptView = EMPTY_PROMPT;
  @state() private recap: RecapData | null = null;
  @state() private gateOpen = false;
  @state() private gateCount = "";
  @state() private toolbar = false;
  @state() private flash: Pulse<"good" | "bad"> | null = null;

  /** Bumped on every flash so the same tone twice still reads as a change. */
  private flashes = 0;
  private unlisten: (() => void) | null = null;

  static override styles = css`
    /* Covers the map without taking it away: the cards are what is clickable. */
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    gq-prompt,
    gq-recap,
    gq-gate,
    gq-toolbar {
      pointer-events: auto;
    }
  `;

  override connectedCallback(): void {
    super.connectedCallback();
    this.unlisten = onEngine(this.onEngineEvent);
    window.addEventListener("keydown", this.onKeydown);
    window.addEventListener("resize", this.onResize);
  }

  override disconnectedCallback(): void {
    this.unlisten?.();
    this.unlisten = null;
    window.removeEventListener("keydown", this.onKeydown);
    window.removeEventListener("resize", this.onResize);
    leaveGame(); // whatever the game was doing, it stops here
    super.disconnectedCallback();
  }

  // Also covers the first render: the mode arrives with it.
  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has("mode")) this.start(this.mode);
  }

  /** Clear the surface, then hand the mode to the engine. */
  private start(mode: string): void {
    this.cards = "none";
    this.prompt = EMPTY_PROMPT;
    this.recap = null;
    this.gateOpen = false;
    this.gateCount = "";
    this.toolbar = false;
    this.flash = null;
    startGame(mode);
  }

  private onEngineEvent = (event: EngineEvent): void => {
    switch (event.type) {
      case "cards":
        this.cards = event.cards;
        break;
      case "prompt":
        this.prompt = { ...this.prompt, ...event.patch };
        break;
      case "recap":
        this.recap = event.recap;
        break;
      case "gate":
        this.gateOpen = event.open;
        if (event.count !== undefined) this.gateCount = event.count;
        break;
      case "toolbar":
        this.toolbar = event.open;
        break;
      case "flash":
        this.flash = event.tone === null ? null : { value: event.tone, n: ++this.flashes };
        break;
      // The header belongs to the shell: pass these along rather than keep them.
      case "stats":
        emit(this, "gq-stats", event.patch);
        break;
      case "record":
        emit(this, "gq-record", event.which);
        break;
    }
  };

  // Escape quits an in-progress game back to the menu. The overlay screens
  // (classement / stats / options) are full pages, not dialogs, so Escape does
  // not dismiss them — you navigate away via their tabs or the HUD.
  private onKeydown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") navigate(paths.menu);
  };

  // The map is drawn for a given box, so a resized window means drawing it again.
  private onResize = (): void => {
    const s = ctx.state;
    if (!s) return;
    if (s.kind === "place") drawPlaceMap(s.basemap!);
    else {
      drawMap(s.feats, s.continent);
      // Capitals mode: the redraw wiped the placed capitals — restore them.
      if (s.kind === "capital") s.placedCaps?.forEach(placeCapital);
    }
  };

  override render() {
    const p = this.prompt;
    return html`
      ${this.cards === "prompt"
        ? html`<gq-prompt
            .label=${p.label}
            .target=${p.target}
            .flagUrl=${p.flagUrl}
            .lives=${p.lives}
            .maxLives=${p.maxLives}
            .feedback=${p.feedback}
            .feedbackKind=${p.feedbackKind}
            .flash=${this.flash}
          ></gq-prompt>`
        : nothing}
      ${this.cards === "recap"
        ? html`<gq-recap
            .data=${this.recap}
            @gq-replay=${(e: CustomEvent<string>) => this.start(e.detail)}
          ></gq-recap>`
        : nothing}
      ${this.toolbar ? html`<gq-toolbar></gq-toolbar>` : nothing}
      ${this.gateOpen
        ? html`<gq-gate .count=${this.gateCount} @gq-start=${() => runCountdown()}></gq-gate>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-play": GqPlay;
  }
}
