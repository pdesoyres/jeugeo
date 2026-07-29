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
      /* Level 3 — one block per look, so a theme can re-dress "the primary
         action" or "the mode tiles" without touching what either is made of. */
      :host {
        --gq-button-lift: -1px;

        --gq-button-primary-bg: var(--gq-color-accent);
        --gq-button-primary-bg-hover: var(--gq-color-border);
        --gq-button-primary-color: var(--gq-color-text-on-accent);
        --gq-button-primary-radius: var(--gq-radius-3xl);
        --gq-button-primary-padding: var(--gq-space-xl);
        --gq-button-primary-font-size: var(--gq-font-size-control);
        --gq-button-primary-margin-top: var(--gq-space-xs);

        --gq-button-tile-bg: var(--gq-color-surface-raised);
        --gq-button-tile-bg-hover: var(--gq-color-border);
        --gq-button-tile-color: var(--gq-color-text);
        --gq-button-tile-border-color: var(--gq-color-border);
        --gq-button-tile-border-color-hover: var(--gq-color-accent);
        --gq-button-tile-radius: var(--gq-radius-3xl);
        --gq-button-tile-padding: var(--gq-pad-control);
        --gq-button-tile-note-color: var(--gq-color-text-muted);
        --gq-button-tile-note-font-size: var(--gq-font-size-caption);

        --gq-button-provider-bg: var(--gq-color-surface-raised);
        --gq-button-provider-bg-hover: var(--gq-color-border);
        --gq-button-provider-color: var(--gq-color-text);
        --gq-button-provider-border-color: var(--gq-color-border);
        --gq-button-provider-border-color-hover: var(--gq-color-accent);
        --gq-button-provider-radius: var(--gq-radius-2xl);
        --gq-button-provider-padding: var(--gq-pad-control);

        --gq-button-destructive-color: var(--gq-color-danger);
        --gq-button-destructive-border-color: var(--gq-color-danger);
        --gq-button-destructive-bg: transparent;
        --gq-button-destructive-bg-hover: var(--gq-color-danger-wash);
        --gq-button-destructive-radius: var(--gq-radius-2xl);
        --gq-button-destructive-padding: var(--gq-space-lg) var(--gq-space-2xl);
      }

      /* The screen's main action, at the foot of a form. */
      :host([variant="primary"]) {
        margin-top: var(--gq-button-primary-margin-top);
      }
      .primary {
        border-radius: var(--gq-button-primary-radius);
        background: var(--gq-button-primary-bg);
        color: var(--gq-button-primary-color);
        font-size: var(--gq-button-primary-font-size);
        padding: var(--gq-button-primary-padding);
        font-weight: var(--gq-font-weight-semibold);
        transition:
          transform var(--gq-transition-lift),
          background var(--gq-transition);
      }
      .primary:hover {
        background: var(--gq-button-primary-bg-hover);
        transform: translateY(var(--gq-button-lift));
      }

      /* A raised tile: one game mode in the menu, its count underneath. */
      .tile {
        display: block;
        border-radius: var(--gq-button-tile-radius);
        border: var(--gq-border-width) solid var(--gq-button-tile-border-color);
        background: var(--gq-button-tile-bg);
        color: var(--gq-button-tile-color);
        padding: var(--gq-button-tile-padding);
        font-weight: var(--gq-font-weight-semibold);
        transition:
          transform var(--gq-transition-lift),
          background var(--gq-transition),
          border-color var(--gq-transition);
      }
      .tile:hover {
        background: var(--gq-button-tile-bg-hover);
        border-color: var(--gq-button-tile-border-color-hover);
        transform: translateY(var(--gq-button-lift));
      }
      .tile ::slotted(small) {
        display: block;
        color: var(--gq-button-tile-note-color);
        font-weight: var(--gq-font-weight-normal);
        font-size: var(--gq-button-tile-note-font-size);
        margin-top: var(--gq-space-3xs);
      }

      /* "Continuer avec Google / GitHub" — quieter than the form's submit button,
         wider than a link. */
      .provider {
        border-radius: var(--gq-button-provider-radius);
        border: var(--gq-border-width) solid var(--gq-button-provider-border-color);
        background: var(--gq-button-provider-bg);
        color: var(--gq-button-provider-color);
        padding: var(--gq-button-provider-padding);
        font-weight: var(--gq-font-weight-semibold);
        transition:
          background var(--gq-transition),
          border-color var(--gq-transition);
      }
      .provider:hover {
        background: var(--gq-button-provider-bg-hover);
        border-color: var(--gq-button-provider-border-color-hover);
      }

      /* An irreversible action that deserves to look like one, rather than hiding
         behind a text link (deleting the account). */
      .destructive {
        font-weight: var(--gq-font-weight-semibold);
        padding: var(--gq-button-destructive-padding);
        border-radius: var(--gq-button-destructive-radius);
        border: var(--gq-border-width) solid var(--gq-button-destructive-border-color);
        background: var(--gq-button-destructive-bg);
        color: var(--gq-button-destructive-color);
        transition: background var(--gq-transition);
      }
      .destructive:hover {
        background: var(--gq-button-destructive-bg-hover);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-button": GqButton;
  }
}
