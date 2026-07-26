// The card layout: a centred, self-contained box for the short focused screens
// (the mode menu, the sign-in ladder, the profile picker, the step-up). Long
// screens use <gq-page> instead.
//
// It is a container, not a dialog: nothing opens on top of anything here, and no
// screen dismisses. It owns its chrome; the content it holds belongs to the
// screen that wrote it, down to the typography — hence `cardText` below, which
// those screens include in their own styles.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

/** A card's heading, lead paragraph and footnote, as its screen writes them. */
export const cardText = css`
  h2 {
    font-family: var(--serif);
    font-weight: 600;
    margin: 0 0 6px;
    font-size: 25px;
  }
  p {
    color: var(--muted);
    margin: 0 0 20px;
    font-size: 14px;
  }
  /* A note at the foot of the card, quieter than the lead. */
  .hint {
    font-size: 12px;
    color: var(--muted);
    margin-top: 14px;
  }
`;

@customElement("gq-card")
export class GqCard extends LitElement {
  /** Roomier: the mode menu spreads its groups over several columns. */
  @property({ type: Boolean, reflect: true }) wide = false;

  static override styles = css`
    :host {
      display: block;
      width: min(440px, 92vw);
      padding: 30px 34px;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      text-align: center;
      box-shadow:
        0 0 0 1px rgba(227, 162, 59, 0.25),
        0 24px 60px rgba(0, 0, 0, 0.55);
    }
    /* The menu lists every mode; widen it so the groups spread into several
       columns (their grid wraps to fit), keeping the card short. The overlay
       scrolls if it still overflows. */
    :host([wide]) {
      width: min(760px, 94vw);
    }
  `;

  override render() {
    return html`<slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-card": GqCard;
  }
}
