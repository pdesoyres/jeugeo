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
        display: block;
        position: relative;
        width: 48px;
        height: 27px;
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
        background: var(--line);
        border-radius: 999px;
        transition: background 0.15s;
        pointer-events: none;
      }
      span::after {
        content: "";
        position: absolute;
        top: 3px;
        left: 3px;
        width: 21px;
        height: 21px;
        background: var(--text);
        border-radius: 50%;
        transition: transform 0.15s;
      }
      input:checked + span {
        background: var(--accent);
      }
      input:checked + span::after {
        transform: translateX(21px);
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
