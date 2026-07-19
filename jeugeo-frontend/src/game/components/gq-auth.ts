// Login / registration screen (shown when logged out). On success it refreshes
// the HUD and routes to the menu.
import { html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { ApiError } from "../core/api.ts";
import { renderPlayerChip } from "../engine/ui.ts";
import { navigate, paths } from "../core/router.ts";
import { login as doLogin, register as doRegister } from "../core/session.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-auth")
export class GqAuth extends GqScreen {
  /** When set, this is the "add another account" flow (already logged in elsewhere). */
  @property({ type: Boolean }) add = false;
  @state() private mode: "login" | "register" = "login";
  @state() private error: string | null = null;
  @state() private busy = false;

  private toggle(): void {
    this.mode = this.mode === "login" ? "register" : "login";
    this.error = null;
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const login = (form.elements.namedItem("login") as HTMLInputElement).value.trim();
    const password = (form.elements.namedItem("password") as HTMLInputElement).value;
    if (login.length < 3) return void (this.error = "Pseudo : 3 caractères minimum.");
    if (password.length < 6) return void (this.error = "Mot de passe : 6 caractères minimum.");

    this.busy = true;
    this.error = null;
    try {
      await (this.mode === "login" ? doLogin(login, password) : doRegister(login, password));
      renderPlayerChip();
      navigate(paths.menu);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  override render() {
    const isLogin = this.mode === "login";
    const title = this.add
      ? isLogin
        ? "Ajouter un compte"
        : "Nouveau compte"
      : isLogin
        ? "Connexion"
        : "Inscription";
    return html`
      <div class="card">
        ${this.add
          ? html`<div class="card-head">
              <h2>${title}</h2>
              <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
            </div>`
          : html`<h2>${title}</h2>`}
        <p>
          ${this.add
            ? "Connectez-vous à un autre compte pour l'ajouter à cet appareil."
            : isLogin
              ? "Connectez-vous pour jouer."
              : "Créez un compte pour jouer et apparaître au classement."}
        </p>
        <form class="auth-form" @submit=${(e: Event) => void this.submit(e)}>
          <input
            name="login"
            type="text"
            maxlength="24"
            placeholder="Pseudo"
            autocomplete="username"
            autofocus
          />
          <input
            name="password"
            type="password"
            maxlength="200"
            placeholder="Mot de passe"
            autocomplete=${isLogin ? "current-password" : "new-password"}
          />
          ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}
          <button class="primary" type="submit" ?disabled=${this.busy}>
            ${this.busy ? "…" : isLogin ? "Se connecter" : "Créer le compte"}
          </button>
        </form>
        <button class="link-btn" @click=${() => this.toggle()}>
          ${isLogin ? "Pas de compte ? Inscrivez-vous" : "Déjà un compte ? Connectez-vous"}
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-auth": GqAuth;
  }
}
