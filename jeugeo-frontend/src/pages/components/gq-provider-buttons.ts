// "ou / Continuer avec Google · GitHub" — the identity providers offered under a
// sign-in form. Three screens show it: signing in, claiming an e-mail, and
// confirming an identity; only the wording and where it leads differ.
//
// These are full-page navigations, not fetches: the consent screen has to be
// reached top-level, and the round-trip starts at a backend URL. Hence `external`
// on each link — it puts `rel="external"` on the anchor, which is what tells the
// router to keep its hands off and let the browser leave. The screen supplies the
// intent and where to come back to; the list of providers is whatever this server
// has credentials for.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";
import { oauthStartUrl } from "../../core/api.ts";
import { providerLabels } from "../../core/errors.ts";
import type { AuthProvider } from "../../core/types.ts";
import "../../design-system/components/gq-button.ts";

@customElement("gq-provider-buttons")
export class GqProviderButtons extends LitElement {
  /** Empty when the server has no provider configured — then nothing renders. */
  @property({ attribute: false }) providers: readonly AuthProvider[] = [];
  /** What the round-trip is for. */
  @property() intent: "login" | "link" | "reauth" = "login";
  /** Where to land afterwards. */
  @property() next = "/";
  /** The verb on each button, before the provider's name. */
  @property() verb = "Continuer avec";
  /** The "ou" rule above the row; off when the buttons stand alone. */
  @property({ type: Boolean }) separator = false;

  static override styles = [
    base,
    css`
      :host {
        /* Level 3 — the "ou" rule, and the column of provider buttons under it. */
        --gq-providers-gap: var(--gq-space-sm);
        --gq-providers-sep-color: var(--gq-color-text-muted);
        --gq-providers-sep-font-size: var(--gq-font-size-small);
        --gq-providers-sep-rule-color: var(--gq-color-border);
        --gq-providers-sep-margin: var(--gq-space-xl) 0 var(--gq-space-lg);
      }
      .sep {
        display: flex;
        align-items: center;
        gap: var(--gq-space-md);
        color: var(--gq-providers-sep-color);
        font-size: var(--gq-providers-sep-font-size);
        text-transform: var(--gq-case-label);
        letter-spacing: var(--gq-letter-spacing-caption-wide);
        margin: var(--gq-providers-sep-margin);
      }
      .sep::before,
      .sep::after {
        content: "";
        flex: 1;
        height: var(--gq-border-width);
        background: var(--gq-providers-sep-rule-color);
      }
      .row {
        display: flex;
        flex-direction: column;
        gap: var(--gq-providers-gap);
      }
    `,
  ];

  override render() {
    if (this.providers.length === 0) return nothing;
    return html`
      ${this.separator ? html`<div class="sep">ou</div>` : nothing}
      <slot></slot>
      <div class="row">
        ${this.providers.map(
          (p) => html`
            <gq-button variant="provider" external href=${oauthStartUrl(p, this.intent, this.next)}>
              ${this.verb} ${providerLabels[p]}
            </gq-button>
          `,
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-provider-buttons": GqProviderButtons;
  }
}
