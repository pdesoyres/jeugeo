// The migration screen for accounts created before e-mail logins. It is blocking
// on purpose (no close button — the router sends you back here, and the API
// refuses game data with `email_required` until it is done): the e-mail becomes
// the account's key, and the old pseudo lives on as its first profile.
//
// Giving the address doesn't finish the migration, it starts it: a link goes out to
// prove the address is really this account's, and <gq-verify-email> is where the
// next step waits. The old pseudo keeps working until that link is followed, so a
// typo here can't lock anyone out of their own account.
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiProviders } from "../core/api.ts";
import {
  type Failure,
  type FieldMap,
  errorCode,
  fieldError,
  formError,
  reportFailure,
  takeUrlOutcome,
} from "../core/errors.ts";
import { emailError } from "../core/validation.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import { currentAccount, logout, setEmail, stagePath } from "../core/session.ts";
import type { AuthProvider } from "../core/types.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-provider-buttons.ts";

/** The one field there is, so the one thing the API can refuse is about it. */
const CLAIM_FIELDS: FieldMap = { email_taken: "email" };

/** The two round-trips this screen can start. */
type Job = "claim" | "logout";

@customElement("gq-claim-email")
export class GqClaimEmail extends LitElement {
  static override styles = [base, fields, cardText];

  @state() private failure: Failure | null = null;
  /** What is in flight, or null. One at a time: the control that started it spins,
   *  the others stop answering. */
  @state() private busy: Job | null = null;
  @state() private providers: AuthProvider[] = [];

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A link flow started from here reports back with a query string.
    const outcome = takeUrlOutcome(paths.claimEmail);
    if (outcome) this.failure = { field: null, message: outcome.message };
    try {
      this.providers = (await apiProviders()).providers;
    } catch {
      this.providers = [];
    }
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const email = fieldValue(e.target as HTMLFormElement, "email").trim();
    const badEmail = emailError(email);
    if (badEmail) return void (this.failure = { field: "email", message: badEmail });

    this.busy = "claim";
    this.failure = null;
    try {
      await setEmail(email);
      emit(this, "gq-session-changed");
      // Straight on to "vérifiez votre boîte mail": the account now holds an address
      // it hasn't proved, which is exactly the rung <gq-verify-email> stands on.
      navigate(stagePath());
    } catch (err) {
      // A stale authentication is not a failure but an intermediate step: the address
      // claimed here becomes the account's key, so the API asks who is typing before
      // it takes it. Confirm, and this screen is where it comes back to — the same
      // detour the Google/GitHub buttons below already make (routes/oauth.ts sends a
      // stale link flow to that very screen).
      if (errorCode(err) === "reauth_required") this.goConfirm();
      else this.failure = reportFailure(err, CLAIM_FIELDS);
    } finally {
      this.busy = null;
    }
  }

  /** Send the visitor to confirm their identity, then come back here to claim. */
  private goConfirm(): void {
    navigate(`${paths.confirmIdentity}?next=${encodeURIComponent(paths.claimEmail)}`);
  }

  private async doLogout(): Promise<void> {
    this.busy = "logout";
    try {
      await logout();
    } finally {
      this.busy = null;
    }
    emit(this, "gq-session-changed");
    navigate(paths.login);
  }

  override render() {
    const pseudo = currentAccount()?.legacyLogin ?? "";
    return html`
      <gq-card>
        <h2>Une adresse e-mail, s'il vous plaît</h2>
        <p>
          Votre compte se connecte encore avec le pseudo <b>${pseudo}</b>. Désormais l'adresse
          e-mail identifie le compte : ajoutez la vôtre pour continuer à jouer. Nous y enverrons un
          lien de confirmation.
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
          ${formError(this.failure)
            ? html`<gq-message>${formError(this.failure)}</gq-message>`
            : nothing}
          <gq-button
            variant="primary"
            type="submit"
            ?loading=${this.busy === "claim"}
            ?disabled=${this.busy !== null}
          >
            M'envoyer le lien de confirmation
          </gq-button>
        </form>
        <gq-provider-buttons
          separator
          .providers=${this.providers}
          intent="link"
          next=${paths.claimEmail}
        >
          <p class="hint">
            Terminez la migration en liant un compte Google ou GitHub : son adresse deviendra celle
            de votre compte, et vous pourrez ensuite vous connecter d'un clic.
          </p>
        </gq-provider-buttons>
        <p class="hint">
          Rien n'est perdu : <b>${pseudo}</b> devient votre premier profil, avec toutes ses parties
          et ses records. Vous pourrez ajouter d'autres profils ensuite, un par joueur.
        </p>
        <gq-link
          ?loading=${this.busy === "logout"}
          ?disabled=${this.busy !== null}
          @click=${() => void this.doLogout()}
        >
          Se déconnecter
        </gq-link>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-claim-email": GqClaimEmail;
  }
}
