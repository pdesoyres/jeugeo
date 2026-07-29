// "Mot de passe oublié" — where one asks for a reset link. Reached from the login
// screen, which is the only place it makes sense: whoever needs it cannot sign in.
//
// The screen says the same thing whatever the address turns out to be, because the
// server does (see jeugeo-backend/src/auth/password-reset.ts): whether an account
// exists at it, whether that address was ever proved, and whether the account signs
// in with a password rather than through Google are all things a stranger typing
// addresses into this form must not learn. Hence a confirmation that carefully
// promises nothing — "si un compte…" — and no failure to report but a server that is
// down or unable to send at all.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiForgotPassword } from "../core/api.ts";
import { type Failure, fieldError, formError, reportFailure } from "../core/errors.ts";
import { emailError } from "../core/validation.ts";
import { paths } from "../core/router.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";

@customElement("gq-forgot-password")
export class GqForgotPassword extends LitElement {
  static override styles = [
    base,
    fields,
    cardText,
    css`
      /* The ways out, at the foot of the card: <gq-link> is inline-flex, so a pair
         of them needs a row that spaces them. */
      .ways {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: var(--gq-space-xl);
      }
    `,
  ];

  @state() private failure: Failure | null = null;
  @state() private busy = false;
  /** The address the link was asked for, once asked: the screen then only reports. */
  @state() private sent: string | null = null;

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const email = fieldValue(e.target as HTMLFormElement, "email").trim();
    const bad = emailError(email);
    if (bad) return void (this.failure = { field: "email", message: bad });

    this.busy = true;
    this.failure = null;
    try {
      await apiForgotPassword(email);
      this.sent = email;
    } catch (err) {
      this.failure = reportFailure(err);
    } finally {
      this.busy = false;
    }
  }

  override render() {
    const message = formError(this.failure);
    return html`
      <gq-card>
        <h2>Mot de passe oublié</h2>
        ${this.sent === null ? this.renderForm(message) : this.renderSent()}
        <div class="ways">
          ${this.sent === null
            ? nothing
            : html`<gq-link @click=${() => (this.sent = null)}>
                Essayer une autre adresse
              </gq-link>`}
          <gq-link href=${paths.login}>Retour à la connexion</gq-link>
        </div>
      </gq-card>
    `;
  }

  private renderForm(message: string | null) {
    return html`
      <p>
        Saisissez l'adresse e-mail de votre compte : nous vous enverrons un lien pour choisir un
        nouveau mot de passe.
      </p>
      <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
        <gq-input
          name="email"
          label="Adresse e-mail"
          type="email"
          maxlength="200"
          autocomplete="email"
          .error=${fieldError(this.failure, "email")}
          autofocus
        ></gq-input>
        ${message ? html`<gq-message>${message}</gq-message>` : nothing}
        <gq-button variant="primary" type="submit" ?loading=${this.busy}>
          M'envoyer le lien
        </gq-button>
      </form>
    `;
  }

  /**
   * What is said once the request is in — deliberately not "a link is on its way".
   * An account signing in through Google only has no password to reset, and saying
   * so here would answer the very question this form refuses to answer. The hint
   * below is how somebody in that case is still helped: by naming the case, not by
   * confirming they are in it.
   */
  private renderSent() {
    return html`
      <gq-message kind="notice">
        Si un compte utilise ${this.sent} et se connecte avec un mot de passe, un lien vient d'y
        partir. Il est valable 30 minutes.
      </gq-message>
      <p class="hint">
        Rien reçu au bout de quelques minutes ? Regardez dans les indésirables. Si votre compte se
        connecte avec Google ou GitHub, il n'a pas de mot de passe : utilisez ce bouton-là sur
        l'écran de connexion.
      </p>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-forgot-password": GqForgotPassword;
  }
}
