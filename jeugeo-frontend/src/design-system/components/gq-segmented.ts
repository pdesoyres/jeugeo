// A row of mutually exclusive choices, short enough to show them all at once
// (how many attempts per zone). Emits `select` with the chosen value; the screen
// decides what that means and passes the new `value` back down.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";

export interface Segment {
  value: string;
  label: string;
}

@customElement("gq-segmented")
export class GqSegmented extends LitElement {
  @property({ attribute: false }) segments: readonly Segment[] = [];
  /** The selected value; nothing is selected when it matches no segment. */
  @property() value = "";
  @property() label = "";

  static override styles = [
    base,
    css`
      :host {
        display: flex;
        gap: 4px;
        background: var(--field);
        border: 1px solid var(--line);
        border-radius: 10px;
        padding: 3px;
      }
      button {
        font: inherit;
        cursor: pointer;
        border: none;
        background: none;
        color: var(--text);
        width: 34px;
        height: 30px;
        border-radius: 7px;
        font-weight: 600;
      }
      button[aria-checked="true"] {
        background: var(--accent);
        color: var(--on-accent);
      }
    `,
  ];

  // The host is the group: no wrapper element inside just to carry the role.
  override connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("role", "radiogroup");
    if (this.label) this.setAttribute("aria-label", this.label);
  }

  private pick(value: string): void {
    if (value === this.value) return;
    this.value = value;
    this.dispatchEvent(
      new CustomEvent<string>("select", { detail: value, bubbles: true, composed: true }),
    );
  }

  override render() {
    return this.segments.map(
      (s) => html`
        <button
          role="radio"
          aria-checked=${s.value === this.value}
          @click=${() => this.pick(s.value)}
        >
          ${s.label}
        </button>
      `,
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-segmented": GqSegmented;
  }
}
