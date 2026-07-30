// "Qui joue ?" — the profile picker. Mandatory when no profile is active (an
// account with several players lands here after signing in), and reachable at any
// time from the header to hand the keyboard to someone else. Picking a profile
// needs no password: within one account, everyone is family.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { icon, iconStyles } from "../design-system/icons.ts";
import { fields } from "../design-system/styles/controls.ts";
import {
  type Failure,
  type FieldMap,
  fieldError,
  formError,
  reportFailure,
  toastError,
} from "../core/errors.ts";
import { profileNameError } from "../core/validation.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import {
  createProfile,
  hasProfile,
  loadSession,
  profileList,
  selectProfile,
  stage,
  stagePath,
} from "../core/session.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";

/** Creating a profile has one field, and one way of being refused that names it. */
const NEW_PROFILE_FIELDS: FieldMap = { profile_name_taken: "name" };

/**
 * What this screen can be waiting on: the profile being picked (there is one tile
 * per profile, and only the one clicked should say it was heard), or the creation
 * of a new one.
 */
type Job = `pick:${string}` | "new-profile";

@customElement("gq-profiles")
export class GqProfiles extends LitElement {
  static override styles = [
    base,
    iconStyles,
    fields,
    cardText,
    css`
      /* Sharing its line with the way out, the title gives up the space it takes
         when it stands alone (the card lays the row itself out). */
      /* Level 3 — the tile one picks a profile with. */
      :host {
        --gq-profiles-tile-min-width: 120px;
        --gq-profiles-tile-padding: var(--gq-space-2xl) var(--gq-space-md);
        --gq-profiles-tile-radius: var(--gq-radius-3xl);
        --gq-profiles-tile-bg: var(--gq-color-surface-raised);
        --gq-profiles-tile-bg-hover: var(--gq-color-surface-hover);
        --gq-profiles-tile-border-color: var(--gq-color-border);
        --gq-profiles-tile-border-color-hover: var(--gq-color-accent);
        --gq-profiles-tile-lift: -1px;
        --gq-profiles-tile-disabled-opacity: 0.6;
        --gq-profiles-avatar-font-size: var(--gq-font-size-title-2xl);
      }
      h2[slot="head"] {
        margin: 0;
        font-size: var(--gq-font-size-title-lg);
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(var(--gq-profiles-tile-min-width), 1fr));
        gap: var(--gq-space-md);
        margin-bottom: var(--gq-space-xl);
      }
      /* Picking a profile is an action, not a navigation (it switches who the
         session plays as), so these stay buttons — dressed here. */
      .profile::part(control) {
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-xs);
        padding: var(--gq-profiles-tile-padding);
        border: var(--gq-border-width) solid var(--gq-profiles-tile-border-color);
        border-radius: var(--gq-profiles-tile-radius);
        background: var(--gq-profiles-tile-bg);
        color: var(--gq-color-text);
        font-weight: var(--gq-font-weight-semibold);
        transition:
          transform var(--gq-transition-lift),
          background var(--gq-transition),
          border-color var(--gq-transition);
      }
      .profile:not([disabled]):hover::part(control) {
        background: var(--gq-profiles-tile-bg-hover);
        border-color: var(--gq-profiles-tile-border-color-hover);
        transform: translateY(var(--gq-profiles-tile-lift));
      }
      .profile[disabled]::part(control) {
        opacity: var(--gq-profiles-tile-disabled-opacity);
      }
      /* The tile being picked is the one thing on this screen still happening: it
         keeps its full colour while the others fade. */
      .profile[loading]::part(control) {
        opacity: 1;
      }
      .avatar {
        font-size: var(--gq-profiles-avatar-font-size);
        line-height: var(--gq-line-height-flat);
      }
      /* A tile is a column — avatar over name — so the spinner the control draws
         before its label would land above the avatar, three rows deep. It stands in
         for the avatar instead: same place, same size, and the name still says which
         profile is being opened. */
      .profile[loading] .avatar {
        display: none;
      }
      .profile[loading]::part(spinner) {
        font-size: var(--gq-font-size-title-lg);
      }
      .name {
        overflow-wrap: anywhere;
      }
    `,
  ];

  @state() private adding = false;
  @state() private failure: Failure | null = null;
  /** What is in flight, or null — one at a time (see {@link Job}). */
  @state() private busy: Job | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    // Draw at once from the mirror, then correct it from the server.
    if (profileList().length === 0) this.adding = true;
    void this.refresh();
  }

  /**
   * Re-read the session from the server on the way in.
   *
   * There is no `GET /profiles`: the list travels inside the session payload every
   * auth/account route answers, so the mirror in core/session.ts is refreshed by
   * everything *this* client does — and by nothing else. Another device signed into
   * the same account (a family has several) can have added or renamed a profile
   * since this app loaded. Every other screen can live with that; the one whose
   * whole subject is the list cannot, so it pays one round-trip on entry.
   */
  private async refresh(): Promise<void> {
    await loadSession();
    emit(this, "gq-session-changed"); // the header draws the same list
    // The account may also have moved rung meanwhile (deleted elsewhere, an e-mail
    // left unproved): the ladder then says which screen is the right one. Same two
    // stages the shell admits here — see <gq-app>.
    const now = stage();
    if (now !== "profile" && now !== "ok") return void navigate(stagePath(now));
    if (profileList().length === 0) this.adding = true;
    this.requestUpdate(); // render() reads the module, not a reactive field
  }

  // Picking is a click on a tile, not a form: there is no field to blame and no
  // form to put a line under, so whatever goes wrong is said in a toast.
  private async pick(id: string): Promise<void> {
    this.busy = `pick:${id}`;
    try {
      await selectProfile(id);
      emit(this, "gq-session-changed");
      navigate(paths.menu);
    } catch (err) {
      toastError(err);
    } finally {
      this.busy = null;
    }
  }

  private async submit(e: Event): Promise<void> {
    e.preventDefault();
    const name = fieldValue(e.target as HTMLFormElement, "name").trim();
    const badName = profileNameError(name);
    if (badName) return void (this.failure = { field: "name", message: badName });

    this.busy = "new-profile";
    this.failure = null;
    try {
      await createProfile(name);
      emit(this, "gq-session-changed");
      navigate(paths.menu);
    } catch (err) {
      this.failure = reportFailure(err, NEW_PROFILE_FIELDS);
    } finally {
      this.busy = null;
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
              <gq-link slot="head" href=${paths.menu}>${icon("close")} Fermer</gq-link>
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
                ?loading=${this.busy === `pick:${p.id}`}
                ?disabled=${this.busy !== null}
                @click=${() => void this.pick(p.id)}
              >
                <span class="avatar">${icon("user")}</span><span class="name">${p.name}</span>
              </gq-button>
            `,
          )}
        </div>
        ${this.adding
          ? html`
              <form class="stack" @submit=${(e: Event) => void this.submit(e)}>
                <gq-input
                  name="name"
                  label="Pseudo du nouveau profil"
                  maxlength="24"
                  autocomplete="nickname"
                  .error=${fieldError(this.failure, "name")}
                  autofocus
                ></gq-input>
                <gq-button
                  variant="primary"
                  type="submit"
                  ?loading=${this.busy === "new-profile"}
                  ?disabled=${this.busy !== null}
                >
                  Créer le profil
                </gq-button>
              </form>
            `
          : nothing}
        ${formError(this.failure)
          ? html`<gq-message>${formError(this.failure)}</gq-message>`
          : nothing}
        ${first
          ? nothing
          : html`<gq-link
              @click=${() => {
                this.adding = !this.adding;
                this.failure = null;
              }}
            >
              ${this.adding ? html`Annuler` : html`${icon("plus")} Nouveau profil`}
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
