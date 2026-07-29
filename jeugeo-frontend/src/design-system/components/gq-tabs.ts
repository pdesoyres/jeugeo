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
        /* Level 3 — the strip, and the underline that marks the open tab. */
        --gq-tabs-gap: var(--gq-space-3xs);
        --gq-tabs-rule-color: var(--gq-color-border);
        --gq-tabs-margin-bottom: var(--gq-space-3xl);
        --gq-tabs-tab-padding: var(--gq-space-md) var(--gq-space-lg);
        --gq-tabs-tab-font-size: var(--gq-font-size-body-lg);
        --gq-tabs-tab-color: var(--gq-color-text-muted);
        --gq-tabs-tab-color-hover: var(--gq-color-text);
        --gq-tabs-tab-color-current: var(--gq-color-text);
        --gq-tabs-underline-width: var(--gq-border-width-emphasis);
        --gq-tabs-underline-color: var(--gq-color-accent);

        display: flex;
        gap: var(--gq-tabs-gap);
        border-bottom: var(--gq-border-width) solid var(--gq-tabs-rule-color);
        margin: 0 0 var(--gq-tabs-margin-bottom);
      }
      gq-button::part(control) {
        font-size: var(--gq-tabs-tab-font-size);
        font-weight: var(--gq-font-weight-semibold);
        color: var(--gq-tabs-tab-color);
        padding: var(--gq-tabs-tab-padding);
        /* The underline sits *on* the strip's own border, so the tab has to be
           pulled up by exactly that border's width — hence the calc rather than
           a -1px that a thicker rule would silently leave behind. */
        margin-bottom: calc(var(--gq-border-width) * -1);
        border-bottom: var(--gq-tabs-underline-width) solid transparent;
        transition:
          color var(--gq-transition),
          border-color var(--gq-transition);
      }
      gq-button:hover::part(control) {
        color: var(--gq-tabs-tab-color-hover);
      }
      gq-button[current]::part(control) {
        color: var(--gq-tabs-tab-color-current);
        border-bottom-color: var(--gq-tabs-underline-color);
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
