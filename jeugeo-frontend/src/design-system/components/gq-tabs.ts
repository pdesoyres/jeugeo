// Secondary navigation inside a page: a strip of links, the open one underlined.
// Styled like the header's primary tabs, one notch quieter.
//
// They look like tabs but they are not a tab widget: each one has its own URL, so
// each one is a link and the strip is a navigation landmark. (A `role="tablist"`
// would promise a keyboard model — arrows moving between panels of one page —
// that nothing here implements, and would hide from assistive technology the one
// thing that is true: these change the page.) Give the host an `aria-label` to say
// which navigation it is.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";
import "./gq-button.ts";

export interface Tab {
  key: string;
  label: string;
  /** The tab's own URL. */
  href: string;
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
      gq-button::part(control) {
        font-size: 14px;
        font-weight: 600;
        color: var(--muted);
        padding: 9px 12px;
        margin-bottom: -1px; /* the underline sits on the strip's own border */
        border-bottom: 2px solid transparent;
        transition:
          color 0.15s,
          border-color 0.15s;
      }
      gq-button:hover::part(control) {
        color: var(--text);
      }
      gq-button[current]::part(control) {
        color: var(--text);
        border-bottom-color: var(--accent);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("role", "navigation");
  }

  override render() {
    return this.tabs.map(
      (t) => html`
        <gq-button href=${t.href} ?current=${t.key === this.current}>${t.label}</gq-button>
      `,
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-tabs": GqTabs;
  }
}
