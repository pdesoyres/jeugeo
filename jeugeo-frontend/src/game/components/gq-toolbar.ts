// The in-game action bar (bottom-left): a single "Quitter" button. Hidden unless
// its `open` property is set. Emits a bubbling `gq-quit` event when pressed.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("gq-toolbar")
export class GqToolbar extends LitElement {
  /** Whether the toolbar is shown (only during a game). */
  @property({ type: Boolean }) open = false;

  static override styles = css`
    .toolbar {
      position: absolute;
      bottom: 14px;
      left: 14px;
      display: flex;
      gap: 8px;
      z-index: 10;
    }
    button {
      font: inherit;
      font-size: 13px;
      cursor: pointer;
      background: rgba(10, 33, 41, 0.9);
      color: var(--text);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 12px;
    }
    button:hover {
      border-color: var(--accent);
    }
  `;

  override render() {
    if (!this.open) return html``;
    return html`
      <div class="toolbar">
        <button
          @click=${() =>
            this.dispatchEvent(new CustomEvent("gq-quit", { bubbles: true, composed: true }))}
        >
          ✕ Quitter (Échap)
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-toolbar": GqToolbar;
  }
}
