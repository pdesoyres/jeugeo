// The in-game action bar (bottom-left): a single "Quitter" link back to the
// menu, the same place Escape goes. Shown only while the $toolbar store is set
// (i.e. during a game).
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { StoreController } from "@nanostores/lit";
import { paths } from "../core/router.ts";
import { $toolbar } from "../core/stores.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-toolbar")
export class GqToolbar extends LitElement {
  private toolbar = new StoreController(this, $toolbar);

  static override styles = css`
    .toolbar {
      position: absolute;
      bottom: 14px;
      left: 14px;
      display: flex;
      gap: 8px;
      z-index: 10;
    }
    gq-button::part(control) {
      font-size: 13px;
      background: rgba(10, 33, 41, 0.9);
      color: var(--text);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 12px;
    }
    gq-button:hover::part(control) {
      border-color: var(--accent);
    }
  `;

  override render() {
    if (!this.toolbar.value) return html``;
    return html`
      <div class="toolbar">
        <gq-button href=${paths.menu}>✕ Quitter (Échap)</gq-button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-toolbar": GqToolbar;
  }
}
