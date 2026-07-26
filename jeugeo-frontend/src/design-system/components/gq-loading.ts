// "Chargement…" — what a screen shows in place of content it has asked the server
// for and not been given yet.
//
// The counterpart of <gq-message kind="empty">, and deliberately not the same thing:
// "aucun score enregistré" and "nous n'avons pas encore les scores" are two different
// sentences, and showing the first while the second is true is a lie the visitor acts
// on. Which is why a list is drawn from `null` (nothing yet) rather than from an empty
// array — see <gq-leaderboard>.
//
// Two things make it more than a spinner with a caption:
//
//   · It waits before showing itself. A round-trip answered in 80 ms would otherwise
//     flash a spinner, and a flash reads as a glitch — worse than no feedback at all.
//     The wait is an `animation-delay`, not a timer: this element is created when the
//     round-trip starts and dropped when it lands, so CSS already knows exactly what
//     a timer would have had to be told.
//   · role="status" — a reader has no way of seeing that a list is missing, so the
//     wait is spoken. Announcing on insertion is the same bargain <gq-message> makes
//     with role="alert": the region is created at the moment it has something to say.
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { base } from "../styles/base.ts";
import "./gq-spinner.ts";

@customElement("gq-loading")
export class GqLoading extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        /* The same room <gq-message kind="empty"> takes: whichever of the two a
           screen ends up drawing, the block below it does not jump. */
        padding: 30px 0;
        color: var(--muted);
        font-size: 14px;
        /* Held back for a quarter of a second — see the note above. */
        opacity: 0;
        animation: appear 0.15s ease-out 0.25s forwards;
      }
      gq-spinner {
        font-size: 18px;
      }
      @keyframes appear {
        to {
          opacity: 1;
        }
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("role", "status");
  }

  override render() {
    // The default is the wording nine screens out of ten want; a screen with
    // something more precise to say slots it in.
    return html`<gq-spinner></gq-spinner><span><slot>Chargement…</slot></span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-loading": GqLoading;
  }
}
