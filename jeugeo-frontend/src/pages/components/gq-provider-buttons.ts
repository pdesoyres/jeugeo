// "ou / Continuer avec Google · GitHub" — the identity providers offered under a
// sign-in form. Three screens show it: signing in, claiming an e-mail, and
// confirming an identity; only the wording and where it leads differ.
//
// These are full-page navigations, not fetches: the consent screen has to be
// reached top-level, so the buttons set location.href instead of going through
// the API client. The screen supplies the intent and where to come back to; the
// list of providers is whatever this server has credentials for.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";
import { buttons } from "../../design-system/styles/controls.ts";
import { oauthStartUrl } from "../../game/core/api.ts";
import { providerLabels } from "../../game/core/auth-errors.ts";
import type { AuthProvider } from "../../game/core/types.ts";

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
    buttons,
    css`
      .sep {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--muted);
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 1px;
        margin: 14px 0 12px;
      }
      .sep::before,
      .sep::after {
        content: "";
        flex: 1;
        height: 1px;
        background: var(--line);
      }
      .row {
        display: flex;
        flex-direction: column;
        gap: 8px;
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
            <button
              class="provider"
              type="button"
              @click=${() => (location.href = oauthStartUrl(p, this.intent, this.next))}
            >
              ${this.verb} ${providerLabels[p]}
            </button>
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
