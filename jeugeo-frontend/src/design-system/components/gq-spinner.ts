// The one animation that *is* the message: a ring that turns while something is
// being waited for.
//
// It says nothing to a reader on purpose (`aria-hidden`): whatever owns the ring is
// what carries the words — the line of a <gq-loading>, the label a <gq-button>
// keeps while it waits — so announcing it here would say the same thing twice, in
// the one place that has no words for it.
//
// Size comes from the font size (the ring is 1em square) and colour from the text,
// so it belongs to whatever draws it without either side having to agree on a value:
//
//   .chip gq-spinner { font-size: 12px; }   /* a small one, in the header's chip */
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { base } from "../styles/base.ts";

@customElement("gq-spinner")
export class GqSpinner extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        /* Level 3. The size is deliberately in em and the colour deliberately
           currentColor: the ring belongs to whatever draws it, without either
           side having to agree on a value. */
        --gq-spinner-size: 1em;
        --gq-spinner-thickness: max(1.5px, 0.11em);
        --gq-spinner-color: currentColor;
        --gq-spinner-duration: var(--gq-duration-spin);
        --gq-spinner-duration-stepped: var(--gq-duration-spin-stepped);

        display: inline-block;
        /* A square of the current line's size, and never squashed by the flex row
           it usually sits in. */
        width: var(--gq-spinner-size);
        height: var(--gq-spinner-size);
        flex: none;
      }
      .ring {
        width: 100%;
        height: 100%;
        border: var(--gq-spinner-thickness) solid var(--gq-spinner-color);
        /* One quarter left open: a complete ring turning looks like a ring
           standing still. */
        border-top-color: transparent;
        border-radius: var(--gq-radius-round);
        animation: spin var(--gq-spinner-duration) var(--gq-easing-linear) infinite;
      }
      /* A spinner cannot simply stop for reduced motion the way the other animations
         here do — the movement is the whole of what it says. It steps instead: the
         same information, without the smooth sweep. */
      @media (prefers-reduced-motion: reduce) {
        .ring {
          animation-duration: var(--gq-spinner-duration-stepped);
          animation-timing-function: steps(8, end);
        }
      }
      @keyframes spin {
        to {
          transform: rotate(1turn);
        }
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    // Decoration: the thing that owns the spinner is what says what is going on.
    this.setAttribute("aria-hidden", "true");
  }

  override render() {
    return html`<div class="ring" part="ring"></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-spinner": GqSpinner;
  }
}
