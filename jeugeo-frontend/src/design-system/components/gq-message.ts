// A line of feedback under a form or in place of a list: the three tones every
// screen needs. Presentation only — the copy and the decision to show it belong
// to the screen.
//
// This is where a failure that concerns a *form as a whole* goes ("your session
// expired", "those two passwords differ"). One that concerns a single field goes
// under it, through <gq-input>'s own `error`; one that concerns no form at all is
// a toast (see gq-toast.ts).
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../styles/base.ts";

export type MessageKind = "error" | "notice" | "empty";

@customElement("gq-message")
export class GqMessage extends LitElement {
  /** error: something failed · notice: it worked · empty: there is nothing here. */
  @property({ reflect: true }) kind: MessageKind = "error";

  // A failure appears in answer to something the visitor just did, so it has to be
  // announced; the element is created when it shows, which is what `alert` expects.
  override willUpdate(): void {
    if (this.kind === "error") this.setAttribute("role", "alert");
    else this.removeAttribute("role");
  }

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
