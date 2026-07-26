// A control that looks like a button — and *is* a link as soon as it is given an
// href (see control.ts for the why and for part="control").
//
//   <gq-button variant="tile" href="/play/europe">Europe</gq-button>   → <a>
//   <gq-button variant="destructive" @click=…>Supprimer</gq-button>    → <button>
//
// `bare`, the default, is the control with no look at all: the screen dresses it
// through `gq-button::part(control)`. The three others are the shared looks, the
// ones that were repeated from screen to screen.
import { css, type CSSResultGroup } from "lit";
import { customElement, property } from "lit/decorators.js";
import { GqControl } from "./control.ts";

export type ButtonVariant = "bare" | "primary" | "tile" | "provider" | "destructive";

@customElement("gq-button")
export class GqButton extends GqControl {
  @property({ reflect: true }) variant: ButtonVariant = "bare";

  protected override get controlClass(): string {
    return this.variant;
  }

  static override styles: CSSResultGroup = [
    GqControl.styles,
    css`
      /* The screen's main action, at the foot of a form. */
      :host([variant="primary"]) {
        margin-top: 6px;
      }
      .primary {
        border-radius: 12px;
        background: var(--accent);
        color: var(--on-accent);
        font-size: 16px;
        padding: 14px;
        font-weight: 600;
        transition:
          transform 0.1s,
          background 0.15s;
      }
      .primary:hover {
        background: var(--line);
        transform: translateY(-1px);
      }

      /* A raised tile: one game mode in the menu, its count underneath. */
      .tile {
        display: block;
        border-radius: 12px;
        border: 1px solid var(--line);
        background: var(--panel-2);
        color: var(--text);
        padding: 12px 14px;
        font-weight: 600;
        transition:
          transform 0.1s,
          background 0.15s,
          border-color 0.15s;
      }
      .tile:hover {
        background: var(--line);
        border-color: var(--accent);
        transform: translateY(-1px);
      }
      .tile ::slotted(small) {
        display: block;
        color: var(--muted);
        font-weight: 400;
        font-size: 11px;
        margin-top: 2px;
      }

      /* "Continuer avec Google / GitHub" — quieter than the form's submit button,
         wider than a link. */
      .provider {
        border-radius: 10px;
        border: 1px solid var(--line);
        background: var(--panel-2);
        color: var(--text);
        padding: 12px 14px;
        font-weight: 600;
        transition:
          background 0.15s,
          border-color 0.15s;
      }
      .provider:hover {
        background: var(--line);
        border-color: var(--accent);
      }

      /* An irreversible action that deserves to look like one, rather than hiding
         behind a text link (deleting the account). */
      .destructive {
        font-weight: 600;
        padding: 11px 16px;
        border-radius: 10px;
        border: 1px solid var(--bad);
        background: transparent;
        color: var(--bad);
        transition: background 0.15s;
      }
      .destructive:hover {
        background: color-mix(in srgb, var(--bad) 18%, transparent);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-button": GqButton;
  }
}
