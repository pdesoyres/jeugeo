// The card layout: a centred, self-contained box for the short focused screens
// (the mode menu, the sign-in ladder, the profile picker, the step-up). Long
// screens use <gq-page> instead.
//
// It is a container, not a dialog: nothing opens on top of anything here, and no
// screen dismisses. It owns its chrome; the content it holds belongs to the
// screen that wrote it, down to the typography — hence `cardText` below, which
// those screens include in their own styles.
//
// A screen whose heading shares its line with an action puts both in the `head`
// slot:
//
//   <gq-card>
//     <h2 slot="head">Qui joue ?</h2>
//     <gq-link slot="head" href="/">✕ Fermer</gq-link>
//     …
//
// The card lays that row out; what the two ends look like stays the screen's
// business, same as everything else it slots in.
import { css, html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators.js";

/**
 * A card's heading, lead paragraph and footnote, as its screen writes them.
 *
 * Level 3, declared on the host of whichever screen includes the fragment —
 * these belong to the *content* of a card rather than to <gq-card> itself,
 * which is why they are not on that component's own host.
 */
export const cardText = css`
  :host {
    --gq-card-title-font: var(--gq-font-display);
    --gq-card-title-font-size: var(--gq-font-size-title-xl);
    --gq-card-title-margin-bottom: var(--gq-space-xs);
    --gq-card-lead-color: var(--gq-color-text-muted);
    --gq-card-lead-font-size: var(--gq-font-size-body-lg);
    --gq-card-lead-margin-bottom: var(--gq-space-4xl);
    --gq-card-hint-color: var(--gq-color-text-muted);
    --gq-card-hint-font-size: var(--gq-font-size-small);
    --gq-card-hint-margin-top: var(--gq-space-xl);
  }
  h2 {
    font-family: var(--gq-card-title-font);
    font-weight: var(--gq-font-weight-semibold);
    margin: 0 0 var(--gq-card-title-margin-bottom);
    font-size: var(--gq-card-title-font-size);
  }
  p {
    color: var(--gq-card-lead-color);
    margin: 0 0 var(--gq-card-lead-margin-bottom);
    font-size: var(--gq-card-lead-font-size);
  }
  /* A note at the foot of the card, quieter than the lead. */
  .hint {
    font-size: var(--gq-card-hint-font-size);
    color: var(--gq-card-hint-color);
    margin-top: var(--gq-card-hint-margin-top);
  }
`;

@customElement("gq-card")
export class GqCard extends LitElement {
  /** Roomier: the mode menu spreads its groups over several columns. */
  @property({ type: Boolean, reflect: true }) wide = false;

  static override styles = css`
    :host {
      /* Level 3 — the box itself. The accent hairline is the first half of the
         shadow: a ring at zero blur, so it follows the corner radius the way a
         border would without taking any room. */
      --gq-card-width: min(440px, 92vw);
      --gq-card-width-wide: min(760px, 94vw);
      --gq-card-padding: var(--gq-pad-card);
      --gq-card-bg: var(--gq-color-surface);
      --gq-card-border-color: var(--gq-color-border);
      --gq-card-radius: var(--gq-radius-xl);
      --gq-card-ring-color: var(--gq-color-accent-edge);
      --gq-card-shadow: 0 0 0 var(--gq-border-width) var(--gq-card-ring-color), var(--gq-shadow-xl);
      --gq-card-head-margin-bottom: var(--gq-space-xl);

      display: block;
      width: var(--gq-card-width);
      padding: var(--gq-card-padding);
      background: var(--gq-card-bg);
      border: var(--gq-border-width) solid var(--gq-card-border-color);
      border-radius: var(--gq-card-radius);
      text-align: center;
      box-shadow: var(--gq-card-shadow);
    }
    /* The menu lists every mode; widen it so the groups spread into several
       columns (their grid wraps to fit), keeping the card short. The overlay
       scrolls if it still overflows. */
    :host([wide]) {
      width: var(--gq-card-width-wide);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--gq-card-head-margin-bottom);
    }
    .head[hidden] {
      display: none;
    }
  `;

  /** Whether anything was slotted into `head` — an empty row still takes space. */
  @state() private hasHead = false;

  private onHeadSlot(e: Event): void {
    this.hasHead = (e.target as HTMLSlotElement).assignedElements().length > 0;
  }

  override render() {
    return html`
      <div class="head" ?hidden=${!this.hasHead}>
        <slot name="head" @slotchange=${(e: Event) => this.onHeadSlot(e)}></slot>
      </div>
      <slot></slot>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-card": GqCard;
  }
}
