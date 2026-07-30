// A control that looks like a button — and *is* a link as soon as it is given an
// href (see control.ts for the why and for part="control").
//
//   <gq-button variant="tile" href="/play/europe">Europe</gq-button>   → <a>
//   <gq-button variant="destructive" @click=…>Supprimer</gq-button>    → <button>
//
// `bare`, the default, is the control with no look at all: the screen dresses it
// through `gq-button::part(control)`. The three others are the shared looks, the
// ones that were repeated from screen to screen.
//
// Every dressed look here is a scrap of paper: it stands off the sheet by its own
// thickness, rises under the pointer, and goes flat when it is pressed. Those
// three states are `--gq-shadow-*`, `--gq-paper-rise` and `--gq-paper-press` and
// nothing else, which is what keeps a "primary" and a "tile" pressing alike.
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
         action" or "the mode tiles" without touching what either is made of.
         The first block is the paper itself, shared by all four. */
      :host {
        --gq-button-rise: var(--gq-paper-rise);
        --gq-button-press: var(--gq-paper-press);
        --gq-button-shadow: var(--gq-shadow-sm);
        --gq-button-shadow-rise: var(--gq-shadow-md);
        --gq-button-shadow-press: none;

        --gq-button-primary-bg: var(--gq-color-accent);
        --gq-button-primary-bg-hover: var(--gq-color-accent-hover);
        --gq-button-primary-color: var(--gq-color-text-on-accent);
        --gq-button-primary-radius: var(--gq-radius-3xl);
        --gq-button-primary-padding: var(--gq-space-lg) var(--gq-space-5xl);
        --gq-button-primary-font: var(--gq-font-display);
        --gq-button-primary-font-size: var(--gq-font-size-control);
        --gq-button-primary-margin-top: var(--gq-space-xs);

        --gq-button-tile-bg: var(--gq-color-surface-sunken);
        --gq-button-tile-bg-hover: var(--gq-color-accent-wash);
        --gq-button-tile-color: var(--gq-color-text);
        --gq-button-tile-border-color: var(--gq-color-border);
        --gq-button-tile-border-color-hover: var(--gq-color-accent);
        --gq-button-tile-border-width: var(--gq-border-width-emphasis);
        --gq-button-tile-radius: var(--gq-radius-3xl);
        --gq-button-tile-padding: var(--gq-pad-control);
        --gq-button-tile-font: var(--gq-font-display);
        --gq-button-tile-font-size: var(--gq-font-size-body-lg);
        --gq-button-tile-note-color: var(--gq-color-text-muted);
        --gq-button-tile-note-font-size: var(--gq-font-size-caption);

        --gq-button-provider-bg: var(--gq-color-surface-sunken);
        --gq-button-provider-bg-hover: var(--gq-color-surface-raised);
        --gq-button-provider-color: var(--gq-color-text);
        --gq-button-provider-border-color: var(--gq-color-border);
        --gq-button-provider-border-color-hover: var(--gq-color-accent);
        --gq-button-provider-radius: var(--gq-radius-2xl);
        --gq-button-provider-padding: var(--gq-pad-control);

        --gq-button-destructive-color: var(--gq-color-danger-ink);
        --gq-button-destructive-border-color: var(--gq-color-danger);
        --gq-button-destructive-bg: var(--gq-color-surface-sunken);
        --gq-button-destructive-bg-hover: var(--gq-color-danger-wash);
        --gq-button-destructive-radius: var(--gq-radius-2xl);
        --gq-button-destructive-padding: var(--gq-space-lg) var(--gq-space-4xl);
      }

      /* What every dressed look shares: a scrap of paper you can pick up. */
      .primary,
      .tile,
      .provider,
      .destructive {
        box-shadow: var(--gq-button-shadow);
        transition:
          transform var(--gq-transition-lift) var(--gq-easing-paper),
          box-shadow var(--gq-transition-lift) var(--gq-easing-paper),
          background var(--gq-transition),
          border-color var(--gq-transition);
      }
      .primary:hover,
      .tile:hover,
      .provider:hover,
      .destructive:hover {
        transform: translateY(var(--gq-button-rise));
        box-shadow: var(--gq-button-shadow-rise);
      }
      /* Pressed flat against the sheet — the shadow goes with it. */
      .primary:active,
      .tile:active,
      .provider:active,
      .destructive:active {
        transform: translateY(var(--gq-button-press));
        box-shadow: var(--gq-button-shadow-press);
      }
      /* A control that is waiting is not a control that can be picked up. */
      :host([loading]) .control,
      :host([disabled]) .control {
        transform: none;
      }

      /* The screen's main action, at the foot of a form. */
      :host([variant="primary"]) {
        margin-top: var(--gq-button-primary-margin-top);
      }
      .primary {
        border-radius: var(--gq-button-primary-radius);
        background: var(--gq-button-primary-bg);
        color: var(--gq-button-primary-color);
        font-family: var(--gq-button-primary-font);
        font-size: var(--gq-button-primary-font-size);
        padding: var(--gq-button-primary-padding);
        font-weight: var(--gq-font-weight-semibold);
      }
      .primary:hover {
        background: var(--gq-button-primary-bg-hover);
      }

      /* A raised tile: one game mode in the menu, its count underneath. */
      .tile {
        display: block;
        border-radius: var(--gq-button-tile-radius);
        border: var(--gq-button-tile-border-width) solid var(--gq-button-tile-border-color);
        background: var(--gq-button-tile-bg);
        color: var(--gq-button-tile-color);
        padding: var(--gq-button-tile-padding);
        font-family: var(--gq-button-tile-font);
        font-size: var(--gq-button-tile-font-size);
        font-weight: var(--gq-font-weight-semibold);
      }
      .tile:hover {
        background: var(--gq-button-tile-bg-hover);
        border-color: var(--gq-button-tile-border-color-hover);
      }
      .tile ::slotted(small) {
        display: block;
        font-family: var(--gq-font-body);
        color: var(--gq-button-tile-note-color);
        font-weight: var(--gq-font-weight-semibold);
        font-size: var(--gq-button-tile-note-font-size);
        margin-top: var(--gq-space-3xs);
      }

      /* "Continuer avec Google / GitHub" — quieter than the form's submit button,
         wider than a link. */
      .provider {
        border-radius: var(--gq-button-provider-radius);
        border: var(--gq-border-width-emphasis) solid var(--gq-button-provider-border-color);
        background: var(--gq-button-provider-bg);
        color: var(--gq-button-provider-color);
        padding: var(--gq-button-provider-padding);
        font-weight: var(--gq-font-weight-bold);
      }
      .provider:hover {
        background: var(--gq-button-provider-bg-hover);
        border-color: var(--gq-button-provider-border-color-hover);
      }

      /* An irreversible action that deserves to look like one, rather than hiding
         behind a text link (deleting the account). */
      .destructive {
        font-weight: var(--gq-font-weight-bold);
        padding: var(--gq-button-destructive-padding);
        border-radius: var(--gq-button-destructive-radius);
        border: var(--gq-border-width-emphasis) solid var(--gq-button-destructive-border-color);
        background: var(--gq-button-destructive-bg);
        color: var(--gq-button-destructive-color);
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
