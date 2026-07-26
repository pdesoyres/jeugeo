// A control that reads as a link: the secondary actions sitting inline in a row,
// and the discreet ways out of a screen. With an href it *is* a link; without one
// it stays a <button>, because half of these open a form or close a panel and
// only the look is shared (see control.ts).
//
//   <gq-link href="/">✕ Fermer</gq-link>                → <a>
//   <gq-link @click=…>Annuler</gq-link>                 → <button>
//   <gq-link danger @click=…>🗑 Retirer</gq-link>        → <button>, in red
import { css, type CSSResultGroup } from "lit";
import { customElement, property } from "lit/decorators.js";
import { GqControl } from "./control.ts";

@customElement("gq-link")
export class GqLink extends GqControl {
  /** A destructive action keeps its colour throughout, hover included. */
  @property({ type: Boolean, reflect: true }) danger = false;

  protected override get controlClass(): string {
    return this.danger ? "link danger" : "link";
  }

  static override styles: CSSResultGroup = [
    GqControl.styles,
    css`
      .link {
        color: var(--muted);
        font-size: 13px;
        padding: 4px;
      }
      .link:hover {
        color: var(--accent);
      }
      .link:disabled {
        opacity: 0.45;
      }
      /* After :hover on purpose — a destructive action keeps its colour throughout. */
      .link.danger,
      .link.danger:hover {
        color: var(--bad);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-link": GqLink;
  }
}
