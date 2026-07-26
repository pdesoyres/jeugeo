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
        position: absolute;
        inset: 0;
        background: var(--panel);
        overflow-y: auto;
        text-align: left;
      }
      .inner {
        width: min(860px, 94vw);
        margin: 0 auto;
        padding: 24px 24px 48px;
      }
      h2 {
        font-family: var(--serif);
        font-weight: 600;
        font-size: 26px;
        margin: 0 0 4px;
      }
      .sub {
        color: var(--muted);
        font-size: 13px;
        margin: 0 0 16px;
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
