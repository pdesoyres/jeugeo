// The layout of the long screens (compte, classement, stats, options): a single
// tall sheet of cream paper laid on the blue table, cut to the app's own edge
// and lifted off it by its own thickness. The counterpart of <gq-card>, which
// cuts a small sheet for the short focused screens.
//
// The host is the scroll box and stays transparent — the table has to show down
// both sides, or the sheet is not a sheet. `.inner` is the paper: it carries the
// cut edge (`--gq-paper-cut-sheet`) and the drop shadow that has to be a filter,
// since `clip-path` would take a `box-shadow` away with it.
//
// Title and subtitle are properties rather than slots: every page has exactly one
// of each, and passing them as text keeps the pages from restating the same
// markup four times. The subtitle takes a template so a page can emphasise a name
// inside it. The heading's icon is a name from the one bank (design-system/
// icons.ts), never a glyph.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";
import { icon, iconStyles, type IconName } from "../../design-system/icons.ts";

@customElement("gq-page")
export class GqPage extends LitElement {
  /** Shown as the page's heading. */
  @property() heading = "";
  /**
   * The icon before it, named in design-system/icons.ts. An attribute, so a page
   * can write `icon="trophy"` in its template as well as bind it.
   */
  @property() icon: IconName | null = null;
  /** One line under it — plain text, or a template with a <b> in it. */
  @property({ attribute: false }) sub: string | TemplateResult | null = null;

  static override styles = [
    base,
    iconStyles,
    css`
      :host {
        /* Level 3 — the sheet, and the heading cut into its top edge. */
        --gq-page-sheet-bg: var(--gq-color-surface);
        --gq-page-sheet-color: var(--gq-color-on-surface);
        --gq-page-sheet-cut: var(--gq-paper-cut-sheet);
        --gq-page-sheet-shadow: var(--gq-paper-drop-lg);
        --gq-page-width: min(var(--gq-measure-page), 94vw);
        --gq-page-margin: var(--gq-space-5xl) var(--gq-space-none) var(--gq-space-8xl);
        --gq-page-padding: var(--gq-space-6xl) var(--gq-space-6xl) var(--gq-space-9xl);
        --gq-page-min-height: 60vh;
        --gq-page-title-font: var(--gq-font-display);
        --gq-page-title-font-size: var(--gq-font-size-title-2xl);
        --gq-page-title-color: var(--gq-color-text);
        --gq-page-title-icon-size: var(--gq-icon-size-title);
        --gq-page-title-icon-color: var(--gq-color-accent-ink);
        --gq-page-sub-color: var(--gq-color-text-muted);
        --gq-page-sub-font-size: var(--gq-font-size-body-lg);
        --gq-page-sub-margin-bottom: var(--gq-space-5xl);

        position: absolute;
        inset: 0;
        overflow-y: auto;
        text-align: left;
        padding: var(--gq-page-margin);
      }
      /* The sheet itself. */
      .inner {
        width: var(--gq-page-width);
        min-height: var(--gq-page-min-height);
        margin: 0 auto;
        padding: var(--gq-page-padding);
        background: var(--gq-page-sheet-bg);
        color: var(--gq-page-sheet-color);
        clip-path: var(--gq-page-sheet-cut);
        filter: var(--gq-page-sheet-shadow);
      }
      h2 {
        display: flex;
        align-items: center;
        gap: var(--gq-space-lg);
        font-family: var(--gq-page-title-font);
        font-weight: var(--gq-font-weight-semibold);
        font-size: var(--gq-page-title-font-size);
        line-height: var(--gq-line-height-tight);
        color: var(--gq-page-title-color);
        margin: 0 0 var(--gq-space-2xs);
      }
      h2 .gq-icon {
        --gq-icon-box: var(--gq-page-title-icon-size);
        color: var(--gq-page-title-icon-color);
      }
      .sub {
        color: var(--gq-page-sub-color);
        font-size: var(--gq-page-sub-font-size);
        margin: 0 0 var(--gq-page-sub-margin-bottom);
      }
      /* --gq-breakpoint-phone. A media query is evaluated before custom
         properties exist, so the token is a definition to check against and this
         literal is the one place it has to be restated. */
      @media (max-width: 560px) {
        :host {
          --gq-page-padding: var(--gq-space-5xl) var(--gq-space-4xl) var(--gq-space-8xl);
          --gq-page-margin: var(--gq-space-lg) var(--gq-space-none) var(--gq-space-8xl);
        }
      }
    `,
  ];

  override render() {
    return html`
      <div class="inner">
        <h2>${this.icon ? icon(this.icon) : nothing}<span>${this.heading}</span></h2>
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
