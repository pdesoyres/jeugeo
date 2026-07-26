// The card layout: a centred, self-contained box for the short focused screens
// (the mode menu, the sign-in ladder, the profile picker, the step-up). Long
// screens use the `.page` layout instead — see game/styles/overlays.css.
//
// It is a container, not a dialog: nothing opens on top of anything here, and no
// screen dismisses. It owns its own chrome in shadow DOM; what it holds stays in
// the light DOM of the screen that wrote it, so the shared overlay styles keep
// applying to the content (including the `gq-card h2` / `gq-card p` typography).
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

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
