// Account screen: shows the current user, and lets them log out or delete their
// account (which cascades their games). Both return to the login screen.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { renderPlayerChip } from "../hud.ts";
import { navigate, paths } from "../router.ts";
import { currentLogin, deleteAccount, logout } from "../session.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-account")
export class GqAccount extends GqScreen {
  private async doLogout(): Promise<void> {
    await logout();
    renderPlayerChip();
    navigate(paths.login);
  }

  private async doDelete(): Promise<void> {
    if (!confirm("Supprimer votre compte et toutes vos parties ? Action irréversible.")) return;
    await deleteAccount();
    renderPlayerChip();
    navigate(paths.login);
  }

  override render() {
    return html`
      <div class="card">
        <div class="card-head">
          <h2>Mon compte</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
        <p class="account-login">Connecté en tant que <b>${currentLogin() ?? ""}</b></p>
        <button class="primary" @click=${() => void this.doLogout()}>Se déconnecter</button>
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
