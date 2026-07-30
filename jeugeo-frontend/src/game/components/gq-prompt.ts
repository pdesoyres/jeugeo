// The live question card as a Lit component: the "Cliquez sur…" label, the
// target (a country/city name, or a flag image in flags mode), the remaining
// lives, and the per-turn feedback line. Every one of them is a property, set by
// the page that owns the game surface (<gq-play>) — this card holds nothing and
// knows nothing of the game behind it. The border pulse on a correct/wrong
// answer arrives the same way, as a token: an animation replays on a *change*,
// so the same tone twice in a row still has to look different from here.
import { css, html, nothing, type PropertyValues } from "lit";
import { GqElement } from "../../design-system/element.ts";
import { customElement, property } from "lit/decorators.js";
import type { FeedbackKind } from "../core/types.ts";
import type { Pulse } from "../../core/types.ts";
import { cartouche } from "./cartouche.ts";

@customElement("gq-prompt")
export class GqPrompt extends GqElement {
  /** The instruction line ("Cliquez sur"…). */
  @property() label = "";
  /** The name to find — empty in flags mode, which shows {@link flagUrl} instead. */
  @property() target = "";
  @property() flagUrl = "";
  @property({ type: Number }) lives = 0;
  /** Total tries allowed on a question; 0 draws no lives row at all (place modes). */
  @property({ type: Number }) maxLives = 0;
  @property() feedback = "";
  @property() feedbackKind: FeedbackKind = "";
  /** Pulse the card border: green ("good"), red ("bad"), or null to clear it. */
  @property({ attribute: false }) flash: Pulse<"good" | "bad" | null> | null = null;

  static override styles = [
    cartouche,
    css`
      /* Level 3 — the card's contents, and the pulse its frame takes on an
         answer. The pulse is written as the cartouche's own rule with the middle
         ring recoloured, so it stays the same frame throughout. */
      :host {
        --gq-prompt-label-color: var(--gq-color-text-muted);
        --gq-prompt-target-font: var(--gq-font-display);
        --gq-prompt-target-font-size: var(--gq-font-size-title-2xl);
        --gq-prompt-flag-width: 190px;
        --gq-prompt-flag-radius: var(--gq-radius-sm);
        --gq-prompt-flag-border-color: color-mix(
          in srgb,
          var(--gq-color-pin-halo) 50%,
          transparent
        );
        /* How many tries are left is consulted mid-round, under a clock, so the
           lives are counted rather than merely noticed: full-size marks, and the
           two states told apart by depth as well as by colour — a try still in
           hand is a disc of paper standing off the card, a spent one is the hole
           it was punched out of. Colour alone would leave the row unreadable to
           anyone who can't separate saffron from grey. */
        --gq-prompt-lives-gap: var(--gq-space-sm);
        --gq-prompt-life-size: var(--gq-mark-size-lg);
        --gq-prompt-life-radius: var(--gq-radius-round);
        --gq-prompt-life-color: var(--gq-color-accent);
        --gq-prompt-life-shadow: var(--gq-shadow-bevel);
        --gq-prompt-life-color-spent: var(--gq-color-life-spent);
        --gq-prompt-life-shadow-spent: var(--gq-shadow-well);
        --gq-prompt-feedback-min-height: var(--gq-space-3xl);
        --gq-prompt-pulse-rule: calc(var(--gq-cartouche-rule) + var(--gq-border-width-emphasis));
        --gq-prompt-pulse-spread: var(--gq-space-5xl);
      }
      .label {
        font-size: var(--gq-font-size-caption);
        color: var(--gq-prompt-label-color);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption-widest);
      }
      .country-name {
        font-family: var(--gq-prompt-target-font);
        font-weight: var(--gq-font-weight-semibold);
        font-size: var(--gq-prompt-target-font-size);
        line-height: var(--gq-line-height-tight);
        margin-top: var(--gq-space-3xs);
      }
      .flag {
        width: var(--gq-prompt-flag-width);
        max-width: 100%;
        height: auto;
        margin: var(--gq-space-sm) auto var(--gq-space-3xs);
        border-radius: var(--gq-prompt-flag-radius);
        border: var(--gq-border-width) solid var(--gq-prompt-flag-border-color);
        box-shadow: var(--gq-shadow-sm);
      }
      .lives {
        margin-top: var(--gq-space-md);
        display: flex;
        gap: var(--gq-prompt-lives-gap);
        justify-content: center;
      }
      .life {
        width: var(--gq-prompt-life-size);
        height: var(--gq-prompt-life-size);
        border-radius: var(--gq-prompt-life-radius);
        background: var(--gq-prompt-life-color);
        box-shadow: var(--gq-prompt-life-shadow);
      }
      .life.lost {
        background: var(--gq-prompt-life-color-spent);
        box-shadow: var(--gq-prompt-life-shadow-spent);
      }
      .feedback {
        min-height: var(--gq-prompt-feedback-min-height);
        margin-top: var(--gq-space-sm);
        font-size: var(--gq-font-size-body);
        font-weight: var(--gq-font-weight-semibold);
      }
      .feedback.good {
        color: var(--gq-color-success-ink);
      }
      .feedback.bad {
        color: var(--gq-color-danger-ink);
      }
      .feedback.warn {
        color: var(--gq-color-warning-ink);
      }
      /* The card-border pulse on a correct (green) / wrong (red) answer. */
      :host(.flash-good) {
        animation: promptGood var(--gq-duration-pulse) var(--gq-easing);
      }
      :host(.flash-bad) {
        animation: promptBad var(--gq-duration-pulse-long) var(--gq-easing);
      }
      @keyframes promptGood {
        0%,
        100% {
          box-shadow: var(--gq-cartouche-frame);
        }
        35% {
          box-shadow:
            0 0 0 var(--gq-cartouche-rule) var(--gq-cartouche-rule-color),
            0 0 0 var(--gq-prompt-pulse-rule) var(--gq-color-success),
            0 0 var(--gq-prompt-pulse-spread) var(--gq-color-success-glow);
        }
      }
      @keyframes promptBad {
        0%,
        100% {
          box-shadow: var(--gq-cartouche-frame);
        }
        20%,
        60% {
          box-shadow:
            0 0 0 var(--gq-cartouche-rule) var(--gq-cartouche-rule-color),
            0 0 0 var(--gq-prompt-pulse-rule) var(--gq-color-danger),
            0 0 var(--gq-prompt-pulse-spread) var(--gq-color-danger-glow);
        }
      }
    `,
  ];

  // A new token restarts the pulse, even for the same tone as last time.
  protected override updated(changed: PropertyValues<this>): void {
    if (!changed.has("flash")) return;
    this.classList.remove("flash-good", "flash-bad");
    if (!this.flash?.value) return;
    void this.offsetWidth; // reflow so the animation restarts
    this.classList.add(this.flash.value === "good" ? "flash-good" : "flash-bad");
  }

  override render() {
    return html`
      <div class="label">${this.label}</div>
      ${this.flagUrl
        ? html`<img class="flag" src=${this.flagUrl} alt="Drapeau à trouver" />`
        : html`<div class="country-name">${this.target}</div>`}
      ${this.maxLives > 0
        ? html`<div
            class="lives"
            role="img"
            aria-label="${this.lives} essai${this.lives > 1 ? "s" : ""} sur ${this.maxLives}"
          >
            ${Array.from(
              { length: this.maxLives },
              (_v, i) => html`<div class="life ${i < this.lives ? "" : "lost"}"></div>`,
            )}
          </div>`
        : nothing}
      <div class="feedback ${this.feedbackKind}">${this.feedback}</div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-prompt": GqPrompt;
  }
}
