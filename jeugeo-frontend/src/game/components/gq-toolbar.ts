// The in-game action bar (bottom-left): a single "Quitter" link back to the
// menu, the same place Escape goes. The page shows it for the length of a game.
import { css, html } from "lit";
import { GqElement } from "../../design-system/element.ts";
import { customElement } from "lit/decorators.js";
import { paths } from "../../core/router.ts";
import { icon, iconStyles } from "../../design-system/icons.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-toolbar")
export class GqToolbar extends GqElement {
  static override styles = [
    iconStyles,
    css`
      :host {
        /* Level 3 — the bar's corner of the map, and the one control on it. */
        --gq-toolbar-inset: var(--gq-space-xl);
        --gq-toolbar-gap: var(--gq-space-sm);
        --gq-toolbar-button-bg: var(--gq-color-surface-floating);
        --gq-toolbar-button-color: var(--gq-color-on-surface-floating);
        --gq-toolbar-button-border-color: var(--gq-color-border);
        --gq-toolbar-button-border-color-hover: var(--gq-color-accent);
        --gq-toolbar-button-radius: var(--gq-radius-xl);
        --gq-toolbar-button-padding: var(--gq-space-sm) var(--gq-space-lg);
      }
      .toolbar {
        position: absolute;
        bottom: var(--gq-toolbar-inset);
        left: var(--gq-toolbar-inset);
        display: flex;
        gap: var(--gq-toolbar-gap);
        z-index: var(--gq-z-overlay);
      }
      gq-button::part(control) {
        font-size: var(--gq-font-size-body);
        background: var(--gq-toolbar-button-bg);
        color: var(--gq-toolbar-button-color);
        border: var(--gq-border-width) solid var(--gq-toolbar-button-border-color);
        border-radius: var(--gq-toolbar-button-radius);
        padding: var(--gq-toolbar-button-padding);
      }
      gq-button:hover::part(control) {
        border-color: var(--gq-toolbar-button-border-color-hover);
      }
    `,
  ];

  override render() {
    return html`
      <div class="toolbar">
        <gq-button href=${paths.menu}>${icon("close")} Quitter (Échap)</gq-button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-toolbar": GqToolbar;
  }
}
