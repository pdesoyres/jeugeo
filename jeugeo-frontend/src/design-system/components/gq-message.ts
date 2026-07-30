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
        /* Level 3 — one colour per tone, and the room the "nothing here" line
           takes: it has to be the room <gq-loading> takes, so that whichever of
           the two a screen draws, what follows does not jump. */
        --gq-message-font-size: var(--gq-font-size-body);
        --gq-message-font-weight: var(--gq-font-weight-semibold);
        --gq-message-color-error: var(--gq-color-danger-ink);
        --gq-message-color-notice: var(--gq-color-success-ink);
        --gq-message-color-empty: var(--gq-color-text-muted);
        --gq-message-empty-padding: var(--gq-space-6xl) var(--gq-space-none);

        display: block;
        font-size: var(--gq-message-font-size);
        font-weight: var(--gq-message-font-weight);
      }
      :host([kind="error"]) {
        color: var(--gq-message-color-error);
      }
      :host([kind="notice"]) {
        color: var(--gq-message-color-notice);
      }
      :host([kind="empty"]) {
        color: var(--gq-message-color-empty);
        font-weight: var(--gq-font-weight-normal);
        text-align: center;
        padding: var(--gq-message-empty-padding);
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
