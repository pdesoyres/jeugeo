// The start gate as a Lit component: a full-surface overlay showing the
// "Commencer" button, then the 3…2…1 countdown. The turn loop (engine/play.ts)
// owns the countdown timing; the page passes each value down as `count`, and
// pressing the button emits a bubbling `gq-start` event back. Each new count
// value is a fresh element (via keyed), so the pop animation restarts on its own.
import { css, html } from "lit";
import { GqElement } from "../../design-system/element.ts";
import { customElement, property } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { emit } from "../../lib/dom.ts";
import { icon, iconStyles } from "../../design-system/icons.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-gate")
export class GqGate extends GqElement {
  /** The countdown value to show ("3", "2", "1", "Partez !"); empty = the start button. */
  @property() count = "";

  static override styles = [
    iconStyles,
    css`
      :host {
        /* Level 3 — the scrim, the one button on it, and the countdown that
         replaces it. The halo widens on hover rather than changing colour, so
         both widths are named. */
        --gq-gate-bg: var(--gq-color-scrim);
        --gq-gate-blur: var(--gq-blur-sm);
        --gq-gate-button-font-size: var(--gq-font-size-title-xs);
        --gq-gate-button-padding: var(--gq-space-2xl) var(--gq-space-8xl);
        --gq-gate-button-radius: var(--gq-radius-xl);
        --gq-gate-button-bg: var(--gq-color-accent);
        --gq-gate-button-bg-hover: var(--gq-color-accent-hover);
        --gq-gate-button-color: var(--gq-color-text-on-accent);
        --gq-gate-halo: 0 0 0 var(--gq-space-2xs) var(--gq-color-accent-ring);
        --gq-gate-halo-hover: 0 0 0 var(--gq-space-sm) var(--gq-color-accent-ring-hover);
        --gq-gate-count-font: var(--gq-font-display);
        --gq-gate-count-font-size: var(--gq-font-size-countdown);
        --gq-gate-count-color: var(--gq-color-text);
        /* One digit wide, so 3 → 2 → 1 does not make the box breathe. */
        --gq-gate-count-min-width: 1ch;
        --gq-gate-count-duration: var(--gq-duration-pulse);
        --gq-gate-count-shadow: var(--gq-shadow-text);

        position: absolute;
        inset: 0;
        z-index: var(--gq-z-gate);
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--gq-gate-bg);
        backdrop-filter: blur(var(--gq-gate-blur));
      }
      .gate-btn::part(control) {
        font-size: var(--gq-gate-button-font-size);
        font-weight: var(--gq-font-weight-bold);
        letter-spacing: var(--gq-letter-spacing-title);
        border-radius: var(--gq-gate-button-radius);
        padding: var(--gq-gate-button-padding);
        background: var(--gq-gate-button-bg);
        color: var(--gq-gate-button-color);
        box-shadow: var(--gq-gate-halo);
        transition:
          background var(--gq-transition),
          box-shadow var(--gq-transition);
      }
      .gate-btn:hover::part(control) {
        background: var(--gq-gate-button-bg-hover);
        box-shadow: var(--gq-gate-halo-hover);
      }
      .gate-btn:active::part(control) {
        background: var(--gq-gate-button-bg);
      }
      .gate-count {
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--gq-gate-count-font);
        font-size: var(--gq-gate-count-font-size);
        font-weight: var(--gq-font-weight-semibold);
        color: var(--gq-gate-count-color);
        text-shadow: var(--gq-gate-count-shadow);
        min-width: var(--gq-gate-count-min-width);
        animation: countPop var(--gq-gate-count-duration) var(--gq-easing);
      }
      @keyframes countPop {
        0% {
          transform: scale(0.3);
          opacity: 0;
        }
        25% {
          transform: scale(1.15);
          opacity: 1;
        }
        100% {
          transform: scale(1);
          opacity: 0.85;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .gate-count {
          animation: none;
        }
      }
    `,
  ];

  override render() {
    const count = this.count;
    // A fresh keyed element per count value replays the pop animation.
    if (count) return keyed(count, html`<div class="gate-count">${count}</div>`);
    return html`<gq-button class="gate-btn" @click=${() => emit(this, "gq-start")}>
      ${icon("start")} Commencer
    </gq-button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-gate": GqGate;
  }
}
