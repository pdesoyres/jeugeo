// The layout of the long screens (compte, classement, stats, options): it fills
// the overlay with its own solid background and lays a readable column down the
// middle. The counterpart of <gq-card>, which centres a small box for the short
// focused screens.
//
// Title and subtitle are properties rather than slots: every page has exactly one
// of each, and passing them as text keeps the pages from restating the same
// markup four times. The subtitle takes a template so a page can emphasise a name
// inside it.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";

@customElement("gq-page")
export class GqPage extends LitElement {
  /** Shown as the page's heading, emoji included. */
  @property() heading = "";
  /** One line under it — plain text, or a template with a <b> in it. */
  @property({ attribute: false }) sub: string | TemplateResult | null = null;

  static override styles = [
    base,
    css`
      :host {
        /* Level 3 — the long screens' own column and heading. */
        --gq-page-bg: var(--gq-color-surface);
        --gq-page-width: min(860px, 94vw);
        --gq-page-padding: var(--gq-space-5xl) var(--gq-space-5xl) var(--gq-space-9xl);
        --gq-page-title-font: var(--gq-font-display);
        --gq-page-title-font-size: var(--gq-font-size-title-2xl);
        --gq-page-sub-color: var(--gq-color-text-muted);
        --gq-page-sub-font-size: var(--gq-font-size-body);
        --gq-page-sub-margin-bottom: var(--gq-space-2xl);

        position: absolute;
        inset: 0;
        background: var(--gq-page-bg);
        overflow-y: auto;
        text-align: left;
      }
      .inner {
        width: var(--gq-page-width);
        margin: 0 auto;
        padding: var(--gq-page-padding);
      }
      h2 {
        font-family: var(--gq-page-title-font);
        font-weight: var(--gq-font-weight-semibold);
        font-size: var(--gq-page-title-font-size);
        margin: 0 0 var(--gq-space-2xs);
      }
      .sub {
        color: var(--gq-page-sub-color);
        font-size: var(--gq-page-sub-font-size);
        margin: 0 0 var(--gq-page-sub-margin-bottom);
      }
    `,
  ];

  override render() {
    return html`
      <div class="inner">
        <h2>${this.heading}</h2>
        ${this.sub === null ? nothing : html`<p class="sub">${this.sub}</p>`}
        <slot></slot>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-page": GqPage;
  }
}
