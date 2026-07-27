// Where a reset link lands: the screen that chooses the new password. The token is
// in the query string — the mail points straight here rather than at the backend,
// because unlike an activation link, following it is not the operation; typing a new
// password is.
//
// So the token is read once on the way in and wiped from the address bar, the way
// every other outcome carried by a URL is (see core/errors.ts): it is a bearer
// credential, and the address bar is the one place it would survive a screenshot or
// a shared history.
//
// Nothing is checked before the form is drawn. A pre-flight round-trip would have to
// carry the token in a URL of its own to save a rare visitor from typing a password
// twice; the failure is named clearly instead, and offers the only fix there is —
// asking for another link.
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import {
  type Failure,
  errorCode,
  fieldError,
  formError,
  messageForCode,
  reportFailure,
} from "../core/errors.ts";
import { MIN_PASSWORD, passwordError } from "../core/validation.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import { resetPassword } from "../core/session.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";

/** The refusals that kill the link itself: no field can fix them, only a new link can. */
const DEAD_CODES = new Set(["reset_invalid", "reset_expired"]);

@customElement("gq-reset-password")
export class GqResetPassword extends LitElement {
  static override styles = [base, fields, cardText];

  @state() private failure: Failure | null = null;
  @state() private busy = false;
  /**
   * Why this link leads nowhere, when it doesn't: an absent token, or one the server
   * refused. Either way the form has nothing left to do and steps aside.
   */
  @state() private dead: string | null = null;

  /** The token, held here rather than in the URL — see the note at the top. */
  private token = "";

  override connectedCallback(): void {
    super.connectedCallback();
    this.token = new URLSearchParams(location.search).get("token") ?? "";
    if (this.token) history.replaceState({}, "", paths.resetPassword);
    else this.dead = messageForCode("reset_invalid");
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const password = fieldValue(form, "password");
    const bad = passwordError(password, "Nouveau mot de passe");
    if (bad) return void (this.failure = { field: "password", message: bad });
    if (fieldValue(form, "confirm") !== password)
      return void (this.failure = {
        field: "confirm",
        message: "Les deux mots de passe ne correspondent pas.",
      });

    this.busy = true;
    this.failure = null;
    try {
      await resetPassword(this.token, password);
      // The reset signed this device out, so the header has to hear about it before
      // the login screen draws — and `?reset=1` is what makes that screen say why.
      emit(this, "gq-session-changed");
      navigate(`${paths.login}?reset=1`);
    } catch (err) {
      const failure = reportFailure(err);
      if (DEAD_CODES.has(errorCode(err))) this.dead = failure?.message ?? null;
      else this.failure = failure;
    } finally {
      this.busy = false;
    }
  }

  override render() {
    return html`
      <gq-card>
        <h2>Nouveau mot de passe</h2>
        ${this.dead === null ? this.renderForm() : this.renderDead(this.dead)}
      </gq-card>
    `;
  }

  private renderForm() {
    const message = formError(this.failure);
    return html`
      <p>
        Choisissez le mot de passe avec lequel vous vous connecterez désormais. Vous serez ensuite
        invité à vous connecter avec.
      </p>
      <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
        <gq-input
          name="password"
          label="Nouveau mot de passe (${MIN_PASSWORD} caractères minimum)"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          .error=${fieldError(this.failure, "password")}
          autofocus
        ></gq-input>
        <gq-input
          name="confirm"
          label="Confirmer le nouveau mot de passe"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          .error=${fieldError(this.failure, "confirm")}
        ></gq-input>
        ${message ? html`<gq-message>${message}</gq-message>` : nothing}
        <gq-button variant="primary" type="submit" ?loading=${this.busy}>
          Enregistrer le mot de passe
        </gq-button>
      </form>
      <gq-link href=${paths.login}>Annuler</gq-link>
    `;
  }

  private renderDead(message: string) {
    return html`
      <gq-message>${message}</gq-message>
      <p class="hint">Votre mot de passe actuel, lui, n'a pas changé.</p>
      <gq-link href=${paths.forgotPassword}>Demander un nouveau lien</gq-link>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-reset-password": GqResetPassword;
  }
}
