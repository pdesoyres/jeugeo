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
        /* Level 3. The inner radius is derived rather than given: a segment sits
           inside the track's padding, so the two corners only stay concentric if
           one follows the other. */
        --gq-segmented-bg: var(--gq-color-surface-sunken);
        --gq-segmented-border-color: var(--gq-color-border);
        --gq-segmented-radius: var(--gq-radius-2xl);
        --gq-segmented-padding: var(--gq-space-2xs);
        --gq-segmented-gap: var(--gq-space-2xs);
        --gq-segmented-item-width: var(--gq-space-7xl);
        --gq-segmented-item-height: var(--gq-space-6xl);
        --gq-segmented-item-radius: calc(var(--gq-segmented-radius) - var(--gq-segmented-padding));
        --gq-segmented-item-color: var(--gq-color-text);
        --gq-segmented-item-bg-selected: var(--gq-color-accent);
        --gq-segmented-item-color-selected: var(--gq-color-text-on-accent);

        display: flex;
        gap: var(--gq-segmented-gap);
        background: var(--gq-segmented-bg);
        border: var(--gq-border-width) solid var(--gq-segmented-border-color);
        border-radius: var(--gq-segmented-radius);
        padding: var(--gq-segmented-padding);
      }
      button {
        font: inherit;
        cursor: pointer;
        border: none;
        background: none;
        color: var(--gq-segmented-item-color);
        width: var(--gq-segmented-item-width);
        height: var(--gq-segmented-item-height);
        border-radius: var(--gq-segmented-item-radius);
        font-weight: var(--gq-font-weight-semibold);
      }
      button[aria-checked="true"] {
        background: var(--gq-segmented-item-bg-selected);
        color: var(--gq-segmented-item-color-selected);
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
