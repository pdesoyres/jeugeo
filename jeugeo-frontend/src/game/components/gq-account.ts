// Account screen: the e-mail the account signs in with, the ways it can sign in
// (password, Google, GitHub), its profiles (rename, delete, add), and the two ways
// out — log out, or delete the account and everything it ever played.
//
// Every mutation in the "sign-in methods" section needs a recent authentication. A
// 403 reauth_required is not an error to show: it means "go confirm, then come
// back", so it routes to <gq-confirm>.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import {
  ApiError,
  apiAuthMethods,
  apiChangePassword,
  apiSetPassword,
  apiUnlinkMethod,
  oauthStartUrl,
} from "../core/api.ts";
import { providerLabels, takeUrlOutcome } from "../core/auth-errors.ts";
import { renderPlayerChip } from "../engine/ui.ts";
import { navigate, paths } from "../core/router.ts";
import {
  createProfile,
  currentAccount,
  currentProfile,
  deleteAccount,
  deleteProfile,
  hasProfile,
  isAuthed,
  logout,
  profileList,
  renameProfile,
} from "../core/session.ts";
import type { AuthMethodsPayload, AuthProvider } from "../core/types.ts";
import { GqScreen } from "./gq-screen.ts";

/** Human date for the "added on …" line. */
const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/** Same wording as the API's `invalid_credentials` on PUT /account/password. */
const WRONG_CURRENT_PASSWORD =
  "Mot de passe actuel incorrect : le mot de passe n'a pas été changé.";

@customElement("gq-account")
export class GqAccount extends GqScreen {
  /** Id of the profile being renamed inline, or null. */
  @state() private editing: string | null = null;
  @state() private adding = false;
  @state() private error: string | null = null;
  /** Success line, e.g. after coming back from a link flow. */
  @state() private notice: string | null = null;
  /** null until the methods have loaded. */
  @state() private auth: AuthMethodsPayload | null = null;
  /** Which password form is open: set a first one, or change the existing one. */
  @state() private passwordForm: "set" | "change" | null = null;

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A link / reauth round-trip reports its outcome in the query string.
    const outcome = takeUrlOutcome(paths.account);
    if (outcome?.kind === "error") this.error = outcome.message;
    if (outcome?.kind === "ok") this.notice = outcome.message;
    await this.loadMethods();
  }

  private async loadMethods(): Promise<void> {
    try {
      this.auth = await apiAuthMethods();
    } catch {
      this.auth = null;
    }
  }

  /** Run a session mutation, refresh the header, and surface its error message. */
  private async run(action: () => Promise<void>): Promise<boolean> {
    this.error = null;
    try {
      await action();
      renderPlayerChip();
      return true;
    } catch (err) {
      // Stale authentication: not a failure, an intermediate step.
      if (err instanceof ApiError && err.code === "reauth_required") {
        this.goConfirm();
        return false;
      }
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
      return false;
    }
  }

  /** Send the visitor to confirm their identity, then come back to this screen. */
  private goConfirm(): void {
    navigate(`${paths.confirmIdentity}?next=${encodeURIComponent(paths.account)}`);
  }

  private async doLogout(): Promise<void> {
    await this.run(logout);
    navigate(paths.login);
  }

  private async doDelete(): Promise<void> {
    if (!confirm("Supprimer votre compte, tous ses profils et toutes leurs parties ?")) return;
    if (!(await this.run(deleteAccount))) return;
    navigate(isAuthed() ? paths.menu : paths.login);
  }

  private async doUnlink(provider: AuthProvider): Promise<void> {
    const label = providerLabels[provider];
    if (!confirm(`Retirer « ${label} » de vos modes de connexion ?`)) return;
    this.notice = null;
    if (
      await this.run(async () => {
        this.auth = await apiUnlinkMethod(provider);
      })
    )
      this.notice = `${label} a été retiré de votre compte.`;
  }

  private async submitPassword(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const field = (name: string): string =>
      (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
    const setting = this.passwordForm === "set";
    const current = field("current");
    // Under 6 characters the server would only answer "Requête invalide." — and no
    // password that short exists anyway, so name the real problem here.
    if (!setting && current.length < 6)
      return void (this.error = current
        ? WRONG_CURRENT_PASSWORD
        : "Saisissez votre mot de passe actuel.");
    const password = field("password");
    if (password.length < 6)
      return void (this.error = "Nouveau mot de passe : 6 caractères minimum.");
    if (field("confirm") !== password)
      return void (this.error = "Les deux nouveaux mots de passe ne correspondent pas.");

    this.notice = null;
    if (
      await this.run(async () => {
        this.auth = setting
          ? await apiSetPassword(password)
          : await apiChangePassword(current, password);
      })
    ) {
      this.passwordForm = null;
      this.notice = setting ? "Mot de passe défini." : "Mot de passe modifié.";
    }
  }

  private renderMethod(provider: AuthProvider, meta: string, canRemove: boolean) {
    return html`
      <div class="method-row">
        <span class="mname">${providerLabels[provider]}</span>
        <span class="mmeta">${meta}</span>
        <button
          class="link-btn danger"
          title=${canRemove
            ? "Retirer ce mode de connexion"
            : "Un compte garde au moins un mode de connexion"}
          ?disabled=${!canRemove}
          @click=${() => void this.doUnlink(provider)}
        >
          🗑 Retirer
        </button>
      </div>
    `;
  }

  private renderPasswordForm() {
    const setting = this.passwordForm === "set";
    return html`
      <form class="auth-form" @submit=${(e: Event) => void this.submitPassword(e)}>
        ${setting
          ? nothing
          : html`<input
              name="current"
              type="password"
              maxlength="200"
              placeholder="Mot de passe actuel"
              autocomplete="current-password"
              autofocus
            />`}
        <input
          name="password"
          type="password"
          maxlength="200"
          placeholder="Nouveau mot de passe (6 caractères minimum)"
          autocomplete="new-password"
          ?autofocus=${setting}
        />
        <input
          name="confirm"
          type="password"
          maxlength="200"
          placeholder="Confirmer le nouveau mot de passe"
          autocomplete="new-password"
        />
        <button class="primary" type="submit">
          ${setting ? "Définir le mot de passe" : "Changer le mot de passe"}
        </button>
        <button class="link-btn" type="button" @click=${() => (this.passwordForm = null)}>
          Annuler
        </button>
      </form>
    `;
  }

  private renderMethods() {
    const auth = this.auth;
    if (!auth) return nothing;
    const hasPassword = auth.methods.some((m) => m.provider === "password");
    return html`
      <h3 class="account-section">Modes de connexion</h3>
      <p class="account-hint">
        Plusieurs façons d'accéder à ce compte, au choix. Le dernier mode restant ne peut pas être
        retiré.
      </p>
      <div class="method-list">
        ${auth.methods.map((m) =>
          this.renderMethod(
            m.provider,
            m.provider === "password"
              ? `ajouté le ${dateFmt.format(new Date(m.addedAt))}`
              : `${m.label ?? m.email ?? ""} · ajouté le ${dateFmt.format(new Date(m.addedAt))}`,
            auth.canRemove,
          ),
        )}
      </div>
      ${this.passwordForm
        ? this.renderPasswordForm()
        : html`
            <div class="method-actions">
              ${auth.linkable.map(
                (p) => html`
                  <button
                    class="link-btn"
                    @click=${() => (location.href = oauthStartUrl(p, "link", paths.account))}
                  >
                    ＋ Lier ${providerLabels[p]}
                  </button>
                `,
              )}
              <button
                class="link-btn"
                @click=${() => (this.passwordForm = hasPassword ? "change" : "set")}
              >
                ${hasPassword ? "🔑 Changer le mot de passe" : "＋ Définir un mot de passe"}
              </button>
            </div>
          `}
    `;
  }

  private async doDeleteProfile(id: string, name: string): Promise<void> {
    if (!confirm(`Supprimer le profil « ${name} » et toutes ses parties ? Action irréversible.`))
      return;
    if (!(await this.run(() => deleteProfile(id)))) return;
    // Deleting the profile that was playing leaves the session without one.
    if (!hasProfile()) navigate(paths.profiles);
  }

  private async submitRename(e: Event, id: string): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("name") as HTMLInputElement).value.trim();
    if (name.length < 3) return void (this.error = "Pseudo : 3 caractères minimum.");
    if (await this.run(() => renameProfile(id, name))) this.editing = null;
  }

  private async submitNew(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("name") as HTMLInputElement).value.trim();
    if (name.length < 3) return void (this.error = "Pseudo : 3 caractères minimum.");
    if (await this.run(() => createProfile(name))) {
      this.adding = false;
      navigate(paths.menu); // a new profile takes over: go play as it
    }
  }

  private renderProfile(id: string, name: string, alone: boolean) {
    if (this.editing === id)
      return html`
        <form class="profile-row" @submit=${(e: Event) => void this.submitRename(e, id)}>
          <input name="name" type="text" maxlength="24" .value=${name} autofocus />
          <button class="link-btn" type="submit">Enregistrer</button>
          <button class="link-btn" type="button" @click=${() => (this.editing = null)}>
            Annuler
          </button>
        </form>
      `;
    const active = currentProfile()?.id === id;
    return html`
      <div class="profile-row">
        <span class="profile-avatar">👤</span>
        <span class="profile-name">${name}</span>
        ${active ? html`<span class="tick">✓</span>` : nothing}
        <button class="link-btn" title="Renommer" @click=${() => (this.editing = id)}>
          ✏️ Renommer
        </button>
        <button
          class="link-btn danger"
          title=${alone ? "Un compte garde au moins un profil" : "Supprimer ce profil"}
          ?disabled=${alone}
          @click=${() => void this.doDeleteProfile(id, name)}
        >
          🗑 Supprimer
        </button>
      </div>
    `;
  }

  override render() {
    const profiles = profileList();
    const alone = profiles.length <= 1;
    return html`
      <div class="card wide">
        <div class="card-head">
          <h2>Mon compte</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
        <p class="account-login">Connecté avec <b>${currentAccount()?.email ?? ""}</b></p>
        ${this.renderMethods()}

        <h3 class="account-section">Profils</h3>
        <p class="account-hint">
          Un profil par joueur : chacun garde ses parties, ses records et ses options.
        </p>
        <div class="profile-list">
          ${profiles.map((p) => this.renderProfile(p.id, p.name, alone))}
        </div>
        ${this.adding
          ? html`
              <form class="auth-form" @submit=${(e: Event) => void this.submitNew(e)}>
                <input
                  name="name"
                  type="text"
                  maxlength="24"
                  placeholder="Pseudo du nouveau profil"
                  autocomplete="nickname"
                  autofocus
                />
                <button class="primary" type="submit">Créer le profil</button>
              </form>
            `
          : html`<button class="link-btn" @click=${() => (this.adding = true)}>
              ＋ Nouveau profil
            </button>`}
        ${this.notice ? html`<div class="auth-notice">${this.notice}</div>` : ""}
        ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}

        <button class="primary" @click=${() => void this.doLogout()}>Se déconnecter</button>
        <button class="link-btn danger account-delete" @click=${() => void this.doDelete()}>
          🗑 Supprimer mon compte et toutes les parties
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-account": GqAccount;
  }
}
