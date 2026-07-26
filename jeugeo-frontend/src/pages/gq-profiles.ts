// "Qui joue ?" — the profile picker. Mandatory when no profile is active (an
// account with several players lands here after signing in), and reachable at any
// time from the header to hand the keyboard to someone else. Picking a profile
// needs no password: within one account, everyone is family.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { ApiError } from "../game/core/api.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import { createProfile, hasProfile, profileList, selectProfile } from "../game/core/session.ts";
import { cardText } from "./components/gq-card.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";

@customElement("gq-profiles")
export class GqProfiles extends LitElement {
  static override styles = [
    base,
    fields,
    cardText,
    css`
      /* Sharing its line with the way out, the title gives up the space it takes
         when it stands alone (the card lays the row itself out). */
      h2[slot="head"] {
        margin: 0;
        font-size: 22px;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 10px;
        margin-bottom: 14px;
      }
      /* Picking a profile is an action, not a navigation (it switches who the
         session plays as), so these stay buttons — dressed here. */
      .profile::part(control) {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 16px 10px;
        border: 1px solid var(--line);
        border-radius: 12px;
        background: var(--panel-2);
        color: var(--text);
        font-weight: 600;
        transition:
          transform 0.1s,
          background 0.15s,
          border-color 0.15s;
      }
      .profile:not([disabled]):hover::part(control) {
        background: var(--line);
        border-color: var(--accent);
        transform: translateY(-1px);
      }
      .profile[disabled]::part(control) {
        opacity: 0.6;
      }
      .avatar {
        font-size: 26px;
        line-height: 1;
      }
      .name {
        overflow-wrap: anywhere;
      }
    `,
  ];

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
          ? html`
              <h2 slot="head">Qui joue ?</h2>
              <gq-link slot="head" href=${paths.menu}>✕ Fermer</gq-link>
            `
          : html`<h2>${first ? "Bienvenue ! Créez votre premier profil" : "Qui joue ?"}</h2>`}
        <p>
          ${first
            ? "Le profil est le joueur : c'est son pseudo qui apparaît au classement."
            : "Chaque profil garde ses propres parties, records et options."}
        </p>
        <div class="grid">
          ${profiles.map(
            (p) => html`
              <gq-button
                class="profile"
                ?disabled=${this.busy}
                @click=${() => void this.pick(p.id)}
              >
                <span class="avatar">👤</span><span class="name">${p.name}</span>
              </gq-button>
            `,
          )}
        </div>
        ${this.adding
          ? html`
              <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
                <input
                  class="field"
                  name="name"
                  type="text"
                  maxlength="24"
                  placeholder="Pseudo du nouveau profil"
                  autocomplete="nickname"
                  autofocus
                />
                <gq-button variant="primary" type="submit" ?disabled=${this.busy}>
                  ${this.busy ? "…" : "Créer le profil"}
                </gq-button>
              </form>
            `
          : nothing}
        ${this.error ? html`<gq-message>${this.error}</gq-message>` : nothing}
        ${first
          ? nothing
          : html`<gq-link
              @click=${() => {
                this.adding = !this.adding;
                this.error = null;
              }}
            >
              ${this.adding ? "Annuler" : "＋ Nouveau profil"}
            </gq-link>`}
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-profiles": GqProfiles;
  }
}
