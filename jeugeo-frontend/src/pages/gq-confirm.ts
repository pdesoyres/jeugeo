// "Confirmez votre identité" — the step-up screen. Sensitive operations (linking or
// removing a sign-in method, changing the password, deleting the account) need a
// recent authentication; when it has gone stale the API answers 403 reauth_required
// and the account screen routes here, as does the backend itself when a link flow
// starts (a navigation can't intercept a 403).
//
// Two ways to confirm, offered only when the account actually has them: the
// password, or a round-trip through an IdP already linked. `pending=link:<provider>`
// carries the operation that was interrupted, so it resumes on its own afterwards.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError, apiAuthMethods, apiReauthPassword, oauthStartUrl } from "../game/core/api.ts";
import { authErrorMessage, providerLabels } from "../game/core/auth-errors.ts";
import { navigate, paths } from "../game/core/router.ts";
import type { AuthMethod, AuthProvider } from "../game/core/types.ts";
import { GqScreen } from "../game/components/gq-screen.ts";
import "./components/gq-card.ts"; // the layout this screen sits in

@customElement("gq-confirm")
export class GqConfirm extends GqScreen {
  @state() private methods: AuthMethod[] | null = null;
  @state() private error: string | null = null;
  @state() private busy = false;

  /** Where to go once the identity is confirmed. */
  private get next(): string {
    const raw = new URLSearchParams(location.search).get("next");
    return raw && raw.startsWith("/") ? raw : paths.account;
  }

  /** The operation to resume, as `link:<provider>`, or null. */
  private get pendingLink(): AuthProvider | null {
    const raw = new URLSearchParams(location.search).get("pending") ?? "";
    const [kind, provider] = raw.split(":");
    return kind === "link" && (provider === "google" || provider === "github") ? provider : null;
  }

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    this.error = authErrorMessage(new URLSearchParams(location.search).get("authError"));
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
    const form = e.target as HTMLFormElement;
    const password = (form.elements.namedItem("password") as HTMLInputElement).value;
    if (password.length < 6) return void (this.error = "Mot de passe : 6 caractères minimum.");

    this.busy = true;
    this.error = null;
    try {
      await apiReauthPassword(password);
      const pending = this.pendingLink;
      // Resume the interrupted operation, or simply go back where we came from.
      if (pending) location.href = oauthStartUrl(pending, "link", this.next);
      else navigate(this.next);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  override render() {
    if (this.methods === null) return html`<gq-card><p>Chargement…</p></gq-card>`;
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
              <form class="auth-form" @submit=${(e: Event) => void this.submit(e)}>
                <input
                  name="password"
                  type="password"
                  maxlength="200"
                  placeholder="Votre mot de passe"
                  autocomplete="current-password"
                  autofocus
                />
                <button class="primary" type="submit" ?disabled=${this.busy}>
                  ${this.busy ? "…" : "Confirmer"}
                </button>
              </form>
            `
          : nothing}
        ${idps.length > 0
          ? html`
              <div class="oauth-row">
                ${idps.map(
                  (p) => html`
                    <button
                      class="oauth ${p}"
                      type="button"
                      @click=${() => (location.href = oauthStartUrl(p, "reauth", this.next))}
                    >
                      Confirmer avec ${providerLabels[p]}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}
        <button class="link-btn" @click=${() => navigate(this.next)}>Annuler</button>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-confirm": GqConfirm;
  }
}
