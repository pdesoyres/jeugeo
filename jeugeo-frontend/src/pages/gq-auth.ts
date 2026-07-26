// Login / registration screen (shown when logged out). The account is keyed by
// e-mail; signing up also names the first profile, since a profile is who actually
// plays. Accounts created before the e-mail migration can still sign in with their
// old pseudo — they land on <gq-claim-email> right after. On success it refreshes
// the HUD and routes on to whatever the session still needs.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError, apiProviders, oauthStartUrl } from "../game/core/api.ts";
import { providerLabels, takeUrlOutcome } from "../game/core/auth-errors.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import {
  hasProfile,
  login as doLogin,
  needsEmail,
  register as doRegister,
} from "../game/core/session.ts";
import type { AuthProvider } from "../game/core/types.ts";
import { GqScreen } from "../game/components/gq-screen.ts";
import "./components/gq-card.ts"; // the layout this screen sits in

@customElement("gq-auth")
export class GqAuth extends GqScreen {
  @state() private mode: "login" | "register" = "login";
  @state() private error: string | null = null;
  @state() private busy = false;
  /** External providers this server offers; empty when none is configured. */
  @state() private providers: AuthProvider[] = [];

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A failed OAuth round-trip comes back here with its reason in the query string.
    const outcome = takeUrlOutcome(paths.login);
    if (outcome) this.error = outcome.message;
    try {
      this.providers = (await apiProviders()).providers;
    } catch {
      this.providers = []; // no buttons rather than a broken screen
    }
  }

  private toggle(): void {
    this.mode = this.mode === "login" ? "register" : "login";
    this.error = null;
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const field = (name: string): string =>
      (form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim() ?? "";
    const identifier = field("identifier");
    const password = (form.elements.namedItem("password") as HTMLInputElement).value;
    const profileName = field("profileName");

    if (this.mode === "register" && !identifier.includes("@"))
      return void (this.error = "Saisissez une adresse e-mail valide.");
    if (identifier.length < 3) return void (this.error = "Identifiant : 3 caractères minimum.");
    if (password.length < 6) return void (this.error = "Mot de passe : 6 caractères minimum.");
    if (this.mode === "register" && profileName.length < 3)
      return void (this.error = "Pseudo : 3 caractères minimum.");

    this.busy = true;
    this.error = null;
    try {
      if (this.mode === "login") await doLogin(identifier, password);
      else await doRegister(identifier, password, profileName);
      renderPlayerChip();
      // A legacy account still owes us an e-mail; an account with several profiles
      // still has to say who is playing.
      navigate(needsEmail() ? paths.claimEmail : hasProfile() ? paths.menu : paths.profiles);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  override render() {
    const isLogin = this.mode === "login";
    return html`
      <gq-card>
        <h2>${isLogin ? "Connexion" : "Inscription"}</h2>
        <p>
          ${isLogin
            ? "Connectez-vous pour jouer."
            : "Créez un compte : une adresse e-mail, et le pseudo du premier joueur."}
        </p>
        <form class="auth-form" @submit=${(e: Event) => void this.submit(e)}>
          <input
            name="identifier"
            type=${isLogin ? "text" : "email"}
            maxlength="200"
            placeholder=${isLogin ? "E-mail (ou ancien pseudo)" : "Adresse e-mail"}
            autocomplete=${isLogin ? "username" : "email"}
            autofocus
          />
          <input
            name="password"
            type="password"
            maxlength="200"
            placeholder="Mot de passe"
            autocomplete=${isLogin ? "current-password" : "new-password"}
          />
          ${isLogin
            ? ""
            : html`<input
                name="profileName"
                type="text"
                maxlength="24"
                placeholder="Pseudo du premier profil"
                autocomplete="nickname"
              />`}
          ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}
          <button class="primary" type="submit" ?disabled=${this.busy}>
            ${this.busy ? "…" : isLogin ? "Se connecter" : "Créer le compte"}
          </button>
        </form>
        ${this.providers.length > 0
          ? html`
              <div class="oauth-sep">ou</div>
              <div class="oauth-row">
                ${this.providers.map(
                  (p) => html`
                    <button
                      class="oauth ${p}"
                      type="button"
                      @click=${() => (location.href = oauthStartUrl(p, "login", paths.menu))}
                    >
                      Continuer avec ${providerLabels[p]}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        ${isLogin
          ? ""
          : html`<p class="hint">
              Un compte peut réunir plusieurs profils (toute la famille), chacun avec ses propres
              statistiques.
            </p>`}
        <button class="link-btn" @click=${() => this.toggle()}>
          ${isLogin ? "Pas de compte ? Inscrivez-vous" : "Déjà un compte ? Connectez-vous"}
        </button>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-auth": GqAuth;
  }
}
