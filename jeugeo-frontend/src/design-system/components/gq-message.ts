// A line of feedback under a form or in place of a list: the three tones every
// screen needs. Presentation only — the copy and the decision to show it belong
// to the screen.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";

export type MessageKind = "error" | "notice" | "empty";

@customElement("gq-message")
export class GqMessage extends LitElement {
  /** error: something failed · notice: it worked · empty: there is nothing here. */
  @property({ reflect: true }) kind: MessageKind = "error";

  static override styles = [
    base,
    css`
      :host {
        display: block;
        font-size: 13px;
        font-weight: 600;
      }
      :host([kind="error"]) {
        color: var(--bad);
      }
      :host([kind="notice"]) {
        color: var(--good);
      }
      :host([kind="empty"]) {
        color: var(--muted);
        font-weight: 400;
        text-align: center;
        padding: 30px 0;
      }
    `,
  ];

  override render() {
    return html`<slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-message": GqMessage;
  }
}
