// Secondary navigation inside a page: a strip of tabs, the open one underlined.
// Styled like the header's primary tabs, one notch quieter.
//
// It reports the tab that was picked and nothing else — whether that means
// navigating, swapping a panel or anything else is the page's business.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";

export interface Tab {
  key: string;
  label: string;
}

@customElement("gq-tabs")
export class GqTabs extends LitElement {
  @property({ attribute: false }) tabs: readonly Tab[] = [];
  /** The key of the open tab. */
  @property() current = "";

  static override styles = [
    base,
    css`
      :host {
        display: flex;
        gap: 2px;
        border-bottom: 1px solid var(--line);
        margin: 0 0 18px;
      }
      button {
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        background: none;
        border: none;
        color: var(--muted);
        padding: 9px 12px;
        margin-bottom: -1px; /* the underline sits on the strip's own border */
        border-bottom: 2px solid transparent;
        transition:
          color 0.15s,
          border-color 0.15s;
      }
      button:hover {
        color: var(--text);
      }
      button[aria-selected="true"] {
        color: var(--text);
        border-bottom-color: var(--accent);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("role", "tablist");
  }

  private pick(key: string): void {
    if (key === this.current) return;
    this.dispatchEvent(
      new CustomEvent<string>("select", { detail: key, bubbles: true, composed: true }),
    );
  }

  override render() {
    return this.tabs.map(
      (t) => html`
        <button role="tab" aria-selected=${t.key === this.current} @click=${() => this.pick(t.key)}>
          ${t.label}
        </button>
      `,
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-tabs": GqTabs;
  }
}
