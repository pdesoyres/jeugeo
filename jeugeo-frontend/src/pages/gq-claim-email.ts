// The migration screen for accounts created before e-mail logins. It is blocking
// on purpose (no close button — the router sends you back here, and the API
// refuses game data with `email_required` until it is done): the e-mail becomes
// the account's key, and the old pseudo lives on as its first profile.
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { ApiError, apiProviders } from "../game/core/api.ts";
import { takeUrlOutcome } from "../game/core/auth-errors.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import { claimEmail, currentAccount, hasProfile, logout } from "../game/core/session.ts";
import type { AuthProvider } from "../game/core/types.ts";
import { cardText } from "./components/gq-card.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-provider-buttons.ts";

@customElement("gq-claim-email")
export class GqClaimEmail extends LitElement {
  static override styles = [base, fields, cardText];

  @state() private error: string | null = null;
  @state() private busy = false;
  @state() private providers: AuthProvider[] = [];

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A link flow started from here reports back with a query string.
    const outcome = takeUrlOutcome(paths.claimEmail);
    if (outcome) this.error = outcome.message;
    try {
      this.providers = (await apiProviders()).providers;
    } catch {
      this.providers = [];
    }
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const email = (form.elements.namedItem("email") as HTMLInputElement).value.trim();
    if (!email.includes("@")) return void (this.error = "Saisissez une adresse e-mail valide.");

    this.busy = true;
    this.error = null;
    try {
      await claimEmail(email);
      renderPlayerChip();
      navigate(hasProfile() ? paths.menu : paths.profiles);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  private async doLogout(): Promise<void> {
    await logout();
    renderPlayerChip();
    navigate(paths.login);
  }

  override render() {
    const pseudo = currentAccount()?.legacyLogin ?? "";
    return html`
      <gq-card>
        <h2>Une adresse e-mail, s'il vous plaît</h2>
        <p>
          Votre compte se connecte encore avec le pseudo <b>${pseudo}</b>. Désormais l'adresse
          e-mail identifie le compte : ajoutez la vôtre pour continuer à jouer.
        </p>
        <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
          <input
            class="field"
            name="email"
            type="email"
            maxlength="200"
            placeholder="Adresse e-mail"
            autocomplete="email"
            autofocus
          />
          ${this.error ? html`<gq-message>${this.error}</gq-message>` : nothing}
          <gq-button variant="primary" type="submit" ?disabled=${this.busy}>
            ${this.busy ? "…" : "Enregistrer mon e-mail"}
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
        <gq-link @click=${() => void this.doLogout()}>Se déconnecter</gq-link>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-claim-email": GqClaimEmail;
  }
}
