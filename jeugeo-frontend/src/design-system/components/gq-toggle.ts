// An on/off switch. It wraps a real checkbox — the accessible thing to click and
// to reach with the keyboard — and paints it as a sliding track.
//
// A native `change` does not cross a shadow boundary (it isn't composed), so the
// event listeners of the screen would never hear it: this re-fires one that does,
// carrying the new state as its detail.
//
// Named <gq-toggle> and not <gq-switch> because `gq-switch` is already the event
// the header fires to switch profile (see components/gq-hud.ts).
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";

@customElement("gq-toggle")
export class GqToggle extends LitElement {
  @property({ type: Boolean }) checked = false;
  /** Read by a screen through `aria-label` on the host when there is no text. */
  @property() label = "";

  static override styles = [
    base,
    css`
      :host {
        /* Level 3. Four of these are given and three are derived, because the
           geometry is interlocked: the knob is what the track's padding leaves
           of its height, and the travel is what the knob leaves of its width. A
           theme that widens the track therefore keeps a round knob centred in
           it, instead of having to solve for three numbers at once. */
        --gq-toggle-width: var(--gq-space-9xl);
        --gq-toggle-height: var(--gq-space-6xl);
        --gq-toggle-padding: var(--gq-space-2xs);
        /* The track is a groove in the sheet, so it reads a *surface*: a line
           colour used as a fill is a line colour that cannot be re-pointed
           without repainting half the app's blocks. */
        --gq-toggle-track-bg: var(--gq-color-surface-active);
        --gq-toggle-track-bg-checked: var(--gq-color-accent);
        /* And the knob is the mark *on* that track. Its hardest job is the
           checked state, where the track is the accent — so that is the ink it
           has to be legible against, rather than the page's text colour, which
           is a colour for text and knows nothing about what it is sitting on. */
        --gq-toggle-knob-bg: var(--gq-color-text-on-accent);
        --gq-toggle-knob-size: calc(var(--gq-toggle-height) - 2 * var(--gq-toggle-padding));
        --gq-toggle-travel: calc(var(--gq-toggle-width) - var(--gq-toggle-height));

        display: block;
        position: relative;
        width: var(--gq-toggle-width);
        height: var(--gq-toggle-height);
        flex: none;
      }
      input {
        opacity: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        cursor: pointer;
      }
      span {
        position: absolute;
        inset: 0;
        background: var(--gq-toggle-track-bg);
        border-radius: var(--gq-radius-full);
        transition: background var(--gq-transition);
        pointer-events: none;
      }
      span::after {
        content: "";
        position: absolute;
        top: var(--gq-toggle-padding);
        left: var(--gq-toggle-padding);
        width: var(--gq-toggle-knob-size);
        height: var(--gq-toggle-knob-size);
        background: var(--gq-toggle-knob-bg);
        border-radius: var(--gq-radius-round);
        transition: transform var(--gq-transition);
      }
      input:checked + span {
        background: var(--gq-toggle-track-bg-checked);
      }
      input:checked + span::after {
        transform: translateX(var(--gq-toggle-travel));
      }
    `,
  ];

  private onChange(e: Event): void {
    this.checked = (e.target as HTMLInputElement).checked;
    this.dispatchEvent(
      new CustomEvent<boolean>("change", {
        detail: this.checked,
        bubbles: true,
        composed: true,
      }),
    );
  }

  override render() {
    return html`
      <input
        type="checkbox"
        aria-label=${this.label}
        .checked=${this.checked}
        @change=${(e: Event) => this.onChange(e)}
      /><span></span>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-toggle": GqToggle;
  }
}
