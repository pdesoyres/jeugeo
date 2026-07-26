// The start gate as a Lit component: a full-surface overlay showing the
// "Commencer" button, then the 3…2…1 countdown. The turn loop (engine/play.ts)
// owns the countdown timing and drives it through the $gate store (open + count);
// this component subscribes and re-renders. Pressing the button emits a bubbling
// `gq-start` event. Each new count value is a fresh element (via keyed), so the
// pop animation restarts on its own.
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { StoreController } from "@nanostores/lit";
import { $gate } from "../core/stores.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-gate")
export class GqGate extends LitElement {
  private gate = new StoreController(this, $gate);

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
    .gate-btn::part(control) {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 0.3px;
      border-radius: 8px;
      padding: 15px 40px;
      background: var(--accent);
      color: var(--on-accent);
      box-shadow: 0 0 0 4px rgba(227, 162, 59, 0.16);
      transition:
        background 0.15s,
        box-shadow 0.15s;
    }
    .gate-btn:hover::part(control) {
      background: var(--accent-soft);
      box-shadow: 0 0 0 7px rgba(227, 162, 59, 0.22);
    }
    .gate-btn:active::part(control) {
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

  // Shown only while the gate is open (start button, then countdown).
  protected override willUpdate(): void {
    this.hidden = !this.gate.value.open;
  }

  override render() {
    const count = this.gate.value.count;
    // A fresh keyed element per count value replays the pop animation.
    if (count) return keyed(count, html`<div class="gate-count">${count}</div>`);
    return html`<gq-button
      class="gate-btn"
      @click=${() =>
        this.dispatchEvent(new CustomEvent("gq-start", { bubbles: true, composed: true }))}
    >
      ▶ Commencer
    </gq-button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-gate": GqGate;
  }
}
