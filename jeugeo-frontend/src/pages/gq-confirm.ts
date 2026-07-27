// "Confirmez votre identité" — the step-up screen. Sensitive operations (linking or
// removing a sign-in method, setting a first password, deleting the account) need a
// recent authentication; when it has gone stale the API answers 403 reauth_required
// and the account screen routes here, as does the backend itself when a link flow
// starts (a navigation can't intercept a 403). Changing a password is the one that
// never lands here: asking for the current one is this screen, inside that form.
//
// Two ways to confirm, offered only when the account actually has them: the
// password, or a round-trip through an IdP already linked. `pending=link:<provider>`
// carries the operation that was interrupted, so it resumes on its own afterwards.
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiAuthMethods, apiReauthPassword, oauthStartUrl } from "../core/api.ts";
import {
  type Failure,
  type FieldMap,
  fieldError,
  formError,
  messageForCode,
  reportFailure,
} from "../core/errors.ts";
import { passwordError } from "../core/validation.ts";
import { navigate, paths, safeNext } from "../core/router.ts";
import type { AuthMethod, AuthProvider } from "../core/types.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-loading.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-provider-buttons.ts";

/** Confirming is one field: a wrong password is about that field, not the form. */
const CONFIRM_FIELDS: FieldMap = { invalid_password: "password" };

@customElement("gq-confirm")
export class GqConfirm extends LitElement {
  static override styles = [base, fields, cardText];

  @state() private methods: AuthMethod[] | null = null;
  @state() private failure: Failure | null = null;
  @state() private busy = false;

  /**
   * Where to go once the identity is confirmed.
   *
   * This screen is reached by a URL, so `?next=` is whatever the link that brought
   * one here says — including `//evil.example`, which `startsWith("/")` reads as a
   * path of ours and the browser reads as another origin. Everything on this card
   * points at it (the "Annuler" link, the IdP buttons, the redirect after the
   * password), so `safeNext` is what keeps all three of them inside the app.
   */
  private get next(): string {
    return safeNext(new URLSearchParams(location.search).get("next"), paths.account);
  }

  /** The operation to resume, as `link:<provider>`, or null. */
  private get pendingLink(): AuthProvider | null {
    const raw = new URLSearchParams(location.search).get("pending") ?? "";
    const [kind, provider] = raw.split(":");
    return kind === "link" && (provider === "google" || provider === "github") ? provider : null;
  }

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A confirmation attempted through an IdP comes back with its reason here.
    const outcome = messageForCode(new URLSearchParams(location.search).get("authError"));
    if (outcome) this.failure = { field: null, message: outcome };
    try {
      this.methods = (await apiAuthMethods()).methods;
    } catch {
      this.methods = [];
    }
  }

  /** Only identities already linked can vouch for this account. */
  private linkedIdps(): AuthProvider[] {
    return (this.methods ?? [])
      .map((m) => m.provider)
      .filter((p): p is AuthProvider => p !== "password");
  }

  private hasPassword(): boolean {
    return (this.methods ?? []).some((m) => m.provider === "password");
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const password = fieldValue(e.target as HTMLFormElement, "password");
    const badPassword = passwordError(password);
    if (badPassword) return void (this.failure = { field: "password", message: badPassword });

    this.busy = true;
    this.failure = null;
    try {
      await apiReauthPassword(password);
      const pending = this.pendingLink;
      // Resume the interrupted operation, or simply go back where we came from.
      if (pending) location.href = oauthStartUrl(pending, "link", this.next);
      else navigate(this.next);
    } catch (err) {
      this.failure = reportFailure(err, CONFIRM_FIELDS);
    } finally {
      this.busy = false;
    }
  }

  override render() {
    // Which ways of confirming to offer is not known until the methods are in, so
    // the card has nothing to draw yet — not an empty one, a waiting one.
    if (this.methods === null) return html`<gq-card><gq-loading></gq-loading></gq-card>`;
    const idps = this.linkedIdps();
    return html`
      <gq-card>
        <h2>Confirmez votre identité</h2>
        <p>
          Par sécurité, cette opération demande une authentification récente. Confirmez, et vous
          reprendrez là où vous en étiez.
        </p>
        ${this.hasPassword()
          ? html`
              <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
                <gq-input
                  name="password"
                  label="Votre mot de passe"
                  type="password"
                  maxlength="200"
                  autocomplete="current-password"
                  .error=${fieldError(this.failure, "password")}
                  autofocus
                ></gq-input>
                <gq-button variant="primary" type="submit" ?loading=${this.busy}>
                  Confirmer
                </gq-button>
              </form>
            `
          : nothing}
        <gq-provider-buttons
          .providers=${idps}
          intent="reauth"
          next=${this.next}
          verb="Confirmer avec"
        ></gq-provider-buttons>
        ${formError(this.failure)
          ? html`<gq-message>${formError(this.failure)}</gq-message>`
          : nothing}
        <gq-link href=${this.next}>Annuler</gq-link>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-confirm": GqConfirm;
  }
}
