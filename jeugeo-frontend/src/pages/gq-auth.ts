// Login / registration screen (shown when logged out). The account is keyed by
// e-mail; signing up also names the first profile, since a profile is who actually
// plays. Accounts created before the e-mail migration can still sign in with their
// old pseudo — they land on <gq-claim-email> right after. On success it refreshes
// the HUD and routes on to whatever the session still needs.
//
// Failures follow the house rule (see core/errors.ts): what a field can fix shows
// under that field, what the form as a whole owes an explanation for shows above
// its button, and a server that is simply down speaks through a toast.
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiProviders } from "../core/api.ts";
import {
  type Failure,
  type FieldMap,
  fieldError,
  formError,
  reportFailure,
  takeUrlOutcome,
} from "../core/errors.ts";
import { emailError, MIN_PASSWORD, passwordError, profileNameError } from "../core/validation.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import { login as doLogin, register as doRegister, stagePath } from "../core/session.ts";
import type { AuthProvider } from "../core/types.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-provider-buttons.ts";

/**
 * What the API can refuse a sign-up for, and which field is to blame. The general
 * copy for `email_taken` goes on to explain how to link this way of signing in to
 * the account that holds the address — good advice coming back from a failed
 * Google round-trip, one line too many under a field.
 */
const SIGNUP_FIELDS: FieldMap = {
  email_taken: {
    field: "identifier",
    message: "Un compte utilise déjà cette adresse e-mail. Connectez-vous plutôt à ce compte.",
  },
  profile_name_taken: "profileName",
};

@customElement("gq-auth")
export class GqAuth extends LitElement {
  static override styles = [base, fields, cardText];

  @state() private mode: "login" | "register" = "login";
  @state() private failure: Failure | null = null;
  /** Good news arriving by URL: an activation link followed on another device. */
  @state() private notice: string | null = null;
  /** The round-trip is in flight: the button it started from says so. */
  @state() private busy = false;
  /** External providers this server offers; empty when none is configured. */
  @state() private providers: AuthProvider[] = [];

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A failed OAuth round-trip comes back here with its reason in the query string,
    // and so does an activation link followed where nobody is signed in.
    const outcome = takeUrlOutcome(paths.login);
    if (outcome?.kind === "error") this.failure = { field: null, message: outcome.message };
    if (outcome?.kind === "ok") this.notice = outcome.message;
    try {
      this.providers = (await apiProviders()).providers;
    } catch {
      this.providers = []; // no buttons rather than a broken screen
    }
  }

  private toggle(): void {
    this.mode = this.mode === "login" ? "register" : "login";
    this.failure = null;
    this.notice = null;
  }

  /** Refuse on a field of this form, without going anywhere near the API. */
  private fail(field: string | null, message: string): void {
    this.failure = { field, message };
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const register = this.mode === "register";
    const identifier = fieldValue(form, "identifier").trim();
    const password = fieldValue(form, "password");
    const profileName = fieldValue(form, "profileName").trim();

    // Signing up takes an e-mail; signing in also accepts the pseudo of an account
    // that hasn't migrated yet, so all we can ask of it is that it exists.
    const badIdentifier = register
      ? emailError(identifier)
      : identifier.length < 3
        ? "Saisissez votre e-mail (ou votre ancien pseudo)."
        : null;
    if (badIdentifier) return this.fail("identifier", badIdentifier);
    const badPassword = passwordError(password);
    if (badPassword) return this.fail("password", badPassword);
    if (register) {
      const badName = profileNameError(profileName);
      if (badName) return this.fail("profileName", badName);
    }

    this.busy = true;
    this.failure = null;
    try {
      if (register) await doRegister(identifier, password, profileName);
      else await doLogin(identifier, password);
      emit(this, "gq-session-changed");
      // Wherever the sign-in ladder now stands: a brand-new account owes us the
      // activation link it was just sent, a legacy one still owes us an e-mail, and
      // an account with several profiles has to say who is playing.
      navigate(stagePath());
    } catch (err) {
      this.failure = reportFailure(err, register ? SIGNUP_FIELDS : {});
    } finally {
      this.busy = false;
    }
  }

  override render() {
    const isLogin = this.mode === "login";
    const message = formError(this.failure);
    return html`
      <gq-card>
        <h2>${isLogin ? "Connexion" : "Inscription"}</h2>
        <p>
          ${isLogin
            ? "Connectez-vous pour jouer."
            : "Créez un compte : une adresse e-mail, et le pseudo du premier joueur. Un lien d'activation vous y sera envoyé."}
        </p>
        ${this.notice ? html`<gq-message kind="notice">${this.notice}</gq-message>` : nothing}
        <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
          <gq-input
            name="identifier"
            label=${isLogin ? "E-mail (ou ancien pseudo)" : "Adresse e-mail"}
            type=${isLogin ? "text" : "email"}
            maxlength="200"
            autocomplete=${isLogin ? "username" : "email"}
            .error=${fieldError(this.failure, "identifier")}
            autofocus
          ></gq-input>
          <gq-input
            name="password"
            label=${isLogin ? "Mot de passe" : `Mot de passe (${MIN_PASSWORD} caractères minimum)`}
            type="password"
            maxlength="200"
            autocomplete=${isLogin ? "current-password" : "new-password"}
            .error=${fieldError(this.failure, "password")}
          ></gq-input>
          ${isLogin
            ? ""
            : html`<gq-input
                name="profileName"
                label="Pseudo du premier profil"
                maxlength="24"
                autocomplete="nickname"
                .error=${fieldError(this.failure, "profileName")}
              ></gq-input>`}
          ${message ? html`<gq-message>${message}</gq-message>` : nothing}
          <gq-button variant="primary" type="submit" ?loading=${this.busy}>
            ${isLogin ? "Se connecter" : "Créer le compte"}
          </gq-button>
        </form>
        ${isLogin
          ? html`<gq-link href=${paths.forgotPassword}>Mot de passe oublié ?</gq-link>`
          : nothing}
        <gq-provider-buttons
          separator
          .providers=${this.providers}
          intent="login"
          next=${paths.menu}
        ></gq-provider-buttons>
        ${isLogin
          ? ""
          : html`<p class="hint">
              Un compte peut réunir plusieurs profils (toute la famille), chacun avec ses propres
              statistiques.
            </p>`}
        <gq-link @click=${() => this.toggle()}>
          ${isLogin ? "Pas de compte ? Inscrivez-vous" : "Déjà un compte ? Connectez-vous"}
        </gq-link>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-auth": GqAuth;
  }
}
