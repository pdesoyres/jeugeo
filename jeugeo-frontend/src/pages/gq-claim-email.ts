// The migration screen for accounts created before e-mail logins. It is blocking
// on purpose (no close button — the router sends you back here, and the API
// refuses game data with `email_required` until it is done): the e-mail becomes
// the account's key, and the old pseudo lives on as its first profile.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError, apiProviders, oauthStartUrl } from "../game/core/api.ts";
import { providerLabels, takeUrlOutcome } from "../game/core/auth-errors.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import { claimEmail, currentAccount, hasProfile, logout } from "../game/core/session.ts";
import type { AuthProvider } from "../game/core/types.ts";
import { GqScreen } from "../game/components/gq-screen.ts";
import "./components/gq-card.ts"; // the layout this screen sits in

@customElement("gq-claim-email")
export class GqClaimEmail extends GqScreen {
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
        <form class="auth-form" @submit=${(e: Event) => void this.submit(e)}>
          <input
            name="email"
            type="email"
            maxlength="200"
            placeholder="Adresse e-mail"
            autocomplete="email"
            autofocus
          />
          ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}
          <button class="primary" type="submit" ?disabled=${this.busy}>
            ${this.busy ? "…" : "Enregistrer mon e-mail"}
          </button>
        </form>
        ${this.providers.length > 0
          ? html`
              <div class="oauth-sep">ou</div>
              <p class="hint">
                Terminez la migration en liant un compte Google ou GitHub : son adresse deviendra
                celle de votre compte, et vous pourrez ensuite vous connecter d'un clic.
              </p>
              <div class="oauth-row">
                ${this.providers.map(
                  (p) => html`
                    <button
                      class="oauth ${p}"
                      type="button"
                      @click=${() => (location.href = oauthStartUrl(p, "link", paths.claimEmail))}
                    >
                      Continuer avec ${providerLabels[p]}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        <p class="hint">
          Rien n'est perdu : <b>${pseudo}</b> devient votre premier profil, avec toutes ses parties
          et ses records. Vous pourrez ajouter d'autres profils ensuite, un par joueur.
        </p>
        <button class="link-btn" @click=${() => void this.doLogout()}>Se déconnecter</button>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-claim-email": GqClaimEmail;
  }
}
