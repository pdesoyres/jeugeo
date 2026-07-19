// Account screen: shows the current user, and lets them log out or delete their
// account (which cascades their games). Both return to the login screen.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { renderPlayerChip } from "../engine/ui.ts";
import { navigate, paths } from "../core/router.ts";
import { currentLogin, deleteAccount, isAuthed, logout } from "../core/session.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-account")
export class GqAccount extends GqScreen {
  private async doLogout(): Promise<void> {
    await logout();
    renderPlayerChip();
    // Log out of this account only; if another account is still logged in on this
    // device, land back on the menu as that account, otherwise on the login screen.
    navigate(isAuthed() ? paths.menu : paths.login);
  }

  private async doDelete(): Promise<void> {
    if (!confirm("Supprimer votre compte et toutes vos parties ? Action irréversible.")) return;
    await deleteAccount();
    renderPlayerChip();
    navigate(isAuthed() ? paths.menu : paths.login);
  }

  override render() {
    return html`
      <div class="card">
        <div class="card-head">
          <h2>Mon compte</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
        <p class="account-login">Connecté en tant que <b>${currentLogin() ?? ""}</b></p>
        <p class="account-hint">
          Utilisez le menu 👤 en haut pour changer de compte ou en ajouter un autre.
        </p>
        <button class="primary" @click=${() => void this.doLogout()}>
          Se déconnecter (retirer ce compte)
        </button>
        <button class="link-btn danger account-delete" @click=${() => void this.doDelete()}>
          🗑 Supprimer mon compte et toutes mes parties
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
