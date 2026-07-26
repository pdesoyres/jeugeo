// "Qui joue ?" — the profile picker. Mandatory when no profile is active (an
// account with several players lands here after signing in), and reachable at any
// time from the header to hand the keyboard to someone else. Picking a profile
// needs no password: within one account, everyone is family.
import { html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { ApiError } from "../game/core/api.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import { createProfile, hasProfile, profileList, selectProfile } from "../game/core/session.ts";
import { GqScreen } from "../game/components/gq-screen.ts";
import "./components/gq-card.ts"; // the layout this screen sits in

@customElement("gq-profiles")
export class GqProfiles extends GqScreen {
  @state() private adding = false;
  @state() private error: string | null = null;
  @state() private busy = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // Nothing to pick yet (a fresh account): go straight to creating a profile.
    if (profileList().length === 0) this.adding = true;
  }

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
    // A brand-new account (signing up through Google or GitHub lands straight here)
    // has nothing to pick from: welcome it instead of showing an empty grid under
    // "Qui joue ?", and leave the creation form open with nothing to cancel into.
    const first = profiles.length === 0;
    return html`
      <gq-card>
        ${closable
          ? html`<div class="card-head">
              <h2>Qui joue ?</h2>
              <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
            </div>`
          : html`<h2>${first ? "Bienvenue ! Créez votre premier profil" : "Qui joue ?"}</h2>`}
        <p>
          ${first
            ? "Le profil est le joueur : c'est son pseudo qui apparaît au classement."
            : "Chaque profil garde ses propres parties, records et options."}
        </p>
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
        ${first
          ? nothing
          : html`<button
              class="link-btn"
              @click=${() => {
                this.adding = !this.adding;
                this.error = null;
              }}
            >
              ${this.adding ? "Annuler" : "＋ Nouveau profil"}
            </button>`}
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-profiles": GqProfiles;
  }
}
