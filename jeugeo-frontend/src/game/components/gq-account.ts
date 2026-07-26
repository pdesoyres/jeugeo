// Account screen: the e-mail the account signs in with, its profiles (rename,
// delete, add), and the two ways out — log out, or delete the account and
// everything it ever played.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError } from "../core/api.ts";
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
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-account")
export class GqAccount extends GqScreen {
  /** Id of the profile being renamed inline, or null. */
  @state() private editing: string | null = null;
  @state() private adding = false;
  @state() private error: string | null = null;

  /** Run a session mutation, refresh the header, and surface its error message. */
  private async run(action: () => Promise<void>): Promise<boolean> {
    this.error = null;
    try {
      await action();
      renderPlayerChip();
      return true;
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
      return false;
    }
  }

  private async doLogout(): Promise<void> {
    await this.run(logout);
    navigate(paths.login);
  }

  private async doDelete(): Promise<void> {
    if (!confirm("Supprimer votre compte, tous ses profils et toutes leurs parties ?")) return;
    await this.run(deleteAccount);
    navigate(isAuthed() ? paths.menu : paths.login);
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
