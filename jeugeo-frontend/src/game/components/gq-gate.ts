// The start gate as a Lit component: a full-surface overlay showing the
// "Commencer" button, then the 3…2…1 countdown. The turn loop (engine/play.ts) owns the
// countdown timing and drives the number through the `count` property; pressing
// the button emits a bubbling `gq-start` event. Each new count value is a fresh
// element (via keyed), so the pop animation restarts on its own.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";

@customElement("gq-gate")
export class GqGate extends LitElement {
  /** The countdown text ("3", "2", "1", "Partez !"); empty shows the start button. */
  @property() count = "";

  static override styles = css`
    :host {
      position: absolute;
      inset: 0;
      z-index: 9;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(7, 26, 32, 0.5);
      backdrop-filter: blur(2px);
    }
    :host([hidden]) {
      display: none;
    }
    .gate-btn {
      font-family: inherit;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 0.3px;
      cursor: pointer;
      border: none;
      border-radius: 8px;
      padding: 15px 40px;
      background: var(--accent);
      color: var(--on-accent);
      box-shadow: 0 0 0 4px rgba(227, 162, 59, 0.16);
      transition:
        background 0.15s,
        box-shadow 0.15s;
    }
    .gate-btn:hover {
      background: var(--accent-soft);
      box-shadow: 0 0 0 7px rgba(227, 162, 59, 0.22);
    }
    .gate-btn:active {
      background: var(--accent);
    }
    .gate-count {
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--serif);
      font-size: 140px;
      font-weight: 600;
      color: var(--text);
      text-shadow: 0 6px 30px rgba(0, 0, 0, 0.6);
      min-width: 1ch;
      animation: countPop 0.8s ease;
    }
    @keyframes countPop {
      0% {
        transform: scale(0.3);
        opacity: 0;
      }
      25% {
        transform: scale(1.15);
        opacity: 1;
      }
      100% {
        transform: scale(1);
        opacity: 0.85;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .gate-count {
        animation: none;
      }
    }
  `;

  override render() {
    // A fresh keyed element per count value replays the pop animation.
    if (this.count) return keyed(this.count, html`<div class="gate-count">${this.count}</div>`);
    return html`<button
      class="gate-btn"
      @click=${() =>
        this.dispatchEvent(new CustomEvent("gq-start", { bubbles: true, composed: true }))}
    >
      ▶ Commencer
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-gate": GqGate;
  }
}
