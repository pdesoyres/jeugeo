// A control that reads as a link: the secondary actions sitting inline in a row,
// and the discreet ways out of a screen. With an href it *is* a link; without one
// it stays a <button>, because half of these open a form or close a panel and
// only the look is shared (see control.ts).
//
//   <gq-link href="/">Fermer</gq-link>                      → <a>
//   <gq-link @click=…>Annuler</gq-link>                 → <button>
//   <gq-link danger @click=…>Retirer</gq-link>             → <button>, in red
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
      :host {
        /* Level 3 — the discreet control. A link is ink on paper: it says so by
           being underlined, at a distance the theme owns, rather than by being
           the one blue word on a cream sheet. */
        --gq-link-color: var(--gq-color-text-muted);
        --gq-link-color-hover: var(--gq-color-accent-ink);
        --gq-link-color-danger: var(--gq-color-danger-ink);
        --gq-link-font-size: var(--gq-font-size-body);
        --gq-link-font-weight: var(--gq-font-weight-bold);
        --gq-link-padding: var(--gq-space-2xs);
        --gq-link-underline-offset: var(--gq-space-1);
        --gq-link-underline-width: var(--gq-border-width-emphasis);
      }
      .link {
        color: var(--gq-link-color);
        font-size: var(--gq-link-font-size);
        font-weight: var(--gq-link-font-weight);
        padding: var(--gq-link-padding);
        gap: var(--gq-space-2xs);
        text-decoration: underline;
        text-decoration-thickness: var(--gq-link-underline-width);
        text-underline-offset: var(--gq-link-underline-offset);
        transition: color var(--gq-transition) var(--gq-easing);
      }
      .link:hover {
        color: var(--gq-link-color-hover);
      }
      .link:disabled {
        opacity: var(--gq-control-disabled-opacity);
      }
      /* A link that waits stops answering like a disabled one, but it is the one
         thing on the screen still happening: it keeps its colour, where the links
         beside it fade. */
      :host([loading]) .link:disabled {
        opacity: 1;
      }
      /* After :hover on purpose — a destructive action keeps its colour throughout. */
      .link.danger,
      .link.danger:hover {
        color: var(--gq-link-color-danger);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-link": GqLink;
  }
}
