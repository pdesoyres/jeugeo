// "Qui joue ?" — the profile picker. Mandatory when no profile is active (an
// account with several players lands here after signing in), and reachable at any
// time from the header to hand the keyboard to someone else. Picking a profile
// needs no password: within one account, everyone is family.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError } from "../core/api.ts";
import { renderPlayerChip } from "../engine/ui.ts";
import { navigate, paths } from "../core/router.ts";
import { createProfile, hasProfile, profileList, selectProfile } from "../core/session.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-profiles")
export class GqProfiles extends GqScreen {
  @state() private adding = false;
  @state() private error: string | null = null;
  @state() private busy = false;

  private async pick(id: string): Promise<void> {
    this.busy = true;
    try {
      await selectProfile(id);
      renderPlayerChip();
      navigate(paths.menu);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("name") as HTMLInputElement).value.trim();
    if (name.length < 3) return void (this.error = "Pseudo : 3 caractères minimum.");

    this.busy = true;
    this.error = null;
    try {
      await createProfile(name);
      renderPlayerChip();
      navigate(paths.menu);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : "Une erreur est survenue. Réessayez.";
    } finally {
      this.busy = false;
    }
  }

  override render() {
    const profiles = profileList();
    // Reached from the header while already playing: allow backing out.
    const closable = hasProfile();
    return html`
      <div class="card">
        ${closable
          ? html`<div class="card-head">
              <h2>Qui joue ?</h2>
              <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
            </div>`
          : html`<h2>Qui joue ?</h2>`}
        <p>Chaque profil garde ses propres parties, records et options.</p>
        <div class="profile-grid">
          ${profiles.map(
            (p) => html`
              <button
                class="profile-card"
                ?disabled=${this.busy}
                @click=${() => void this.pick(p.id)}
              >
                <span class="profile-avatar">👤</span><span class="profile-name">${p.name}</span>
              </button>
            `,
          )}
        </div>
        ${this.adding
          ? html`
              <form class="auth-form" @submit=${(e: Event) => void this.submit(e)}>
                <input
                  name="name"
                  type="text"
                  maxlength="24"
                  placeholder="Pseudo du nouveau profil"
                  autocomplete="nickname"
                  autofocus
                />
                <button class="primary" type="submit" ?disabled=${this.busy}>
                  ${this.busy ? "…" : "Créer le profil"}
                </button>
              </form>
            `
          : nothing}
        ${this.error ? html`<div class="auth-error">${this.error}</div>` : ""}
        <button
          class="link-btn"
          @click=${() => {
            this.adding = !this.adding;
            this.error = null;
          }}
        >
          ${this.adding ? "Annuler" : "＋ Nouveau profil"}
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-profiles": GqProfiles;
  }
}
