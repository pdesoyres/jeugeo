// The live question card as a Lit component: the "Cliquez sur…" label, the
// target (a country/city name, or a flag image in flags mode), the remaining
// lives, and the per-turn feedback line. The turn loop drives it through its
// reactive properties (see engine/ui.ts); `flash()` pulses the card border on a
// correct/wrong answer. Sits in the same spot as <gq-recap>; only one shows.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { cartouche } from "./cartouche.ts";

/** Feedback tone: colours the message (empty = neutral/hidden). */
export type FeedbackKind = "good" | "bad" | "warn" | "";

@customElement("gq-prompt")
export class GqPrompt extends LitElement {
  /** The instruction line above the target ("Cliquez sur", "Placez sur la carte"…). */
  @property() label = "";
  /** The target's name; shown unless {@link flagUrl} is set (flags mode). */
  @property() targetName = "";
  /** Flag image URL for flags mode; when set it replaces the name. */
  @property() flagUrl = "";
  /** Remaining lives (dots lit); 0 with {@link maxLives} 0 hides the row (place mode). */
  @property({ type: Number }) lives = 0;
  @property({ type: Number }) maxLives = 0;
  @property() feedback = "";
  @property() feedbackKind: FeedbackKind = "";

  static override styles = [
    cartouche,
    css`
      .label {
        font-size: 11px;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 2px;
      }
      .country-name {
        font-family: var(--serif);
        font-weight: 600;
        font-size: 26px;
        line-height: 1.1;
        margin-top: 3px;
      }
      .flag {
        width: 190px;
        max-width: 100%;
        height: auto;
        margin: 8px auto 2px;
        border-radius: 4px;
        border: 1px solid rgba(255, 244, 214, 0.5);
        box-shadow: 0 3px 12px rgba(0, 0, 0, 0.5);
      }
      .lives {
        margin-top: 9px;
        display: flex;
        gap: 6px;
        justify-content: center;
      }
      .life {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--accent);
        box-shadow: 0 0 8px rgba(227, 162, 59, 0.6);
      }
      .life.lost {
        background: #2f4a47;
        box-shadow: none;
      }
      .feedback {
        min-height: 18px;
        margin-top: 7px;
        font-size: 13px;
        font-weight: 600;
      }
      .feedback.good {
        color: var(--good);
      }
      .feedback.bad {
        color: var(--bad);
      }
      .feedback.warn {
        color: var(--warn);
      }
      /* The card-border pulse on a correct (green) / wrong (red) answer. */
      :host(.flash-good) {
        animation: promptGood 0.85s ease;
      }
      :host(.flash-bad) {
        animation: promptBad 1.3s ease;
      }
      @keyframes promptGood {
        0%,
        100% {
          box-shadow:
            0 0 0 3px var(--sea-deep),
            0 0 0 4px rgba(227, 162, 59, 0.45),
            0 14px 34px rgba(0, 0, 0, 0.45);
        }
        35% {
          box-shadow:
            0 0 0 3px var(--sea-deep),
            0 0 0 5px var(--good),
            0 0 22px rgba(79, 168, 133, 0.6);
        }
      }
      @keyframes promptBad {
        0%,
        100% {
          box-shadow:
            0 0 0 3px var(--sea-deep),
            0 0 0 4px rgba(227, 162, 59, 0.45),
            0 14px 34px rgba(0, 0, 0, 0.45);
        }
        20%,
        60% {
          box-shadow:
            0 0 0 3px var(--sea-deep),
            0 0 0 5px var(--bad),
            0 0 22px rgba(204, 92, 68, 0.6);
        }
      }
    `,
  ];

  /** Pulse the card border green (good) or red (bad); restarts if already running. */
  flash(kind: "good" | "bad"): void {
    this.clearFlash();
    void this.offsetWidth; // reflow so the animation restarts
    this.classList.add(kind === "good" ? "flash-good" : "flash-bad");
  }

  /** Remove any in-progress flash (on a fresh turn). */
  clearFlash(): void {
    this.classList.remove("flash-good", "flash-bad");
  }

  override render() {
    return html`
      <div class="label">${this.label}</div>
      ${this.flagUrl
        ? html`<img class="flag" src=${this.flagUrl} alt="Drapeau à trouver" />`
        : html`<div class="country-name">${this.targetName}</div>`}
      ${this.maxLives > 0
        ? html`<div class="lives">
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
