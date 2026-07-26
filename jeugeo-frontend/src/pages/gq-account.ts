// "Mon compte" — a full page, not a dialog: it fills the overlay and is left
// through the header nav like any other page. It is split into three sub-pages,
// one per tab, each with its own URL: the profiles (default), the ways into the
// account (sign-in methods + password), and the account deletion.
//
// Signing out is deliberately absent: it lives in the header's profile menu.
//
// Every mutation in the "Connexions" tab needs a recent authentication. A 403
// reauth_required is not an error to show: it means "go confirm, then come
// back", so it routes to <gq-confirm>.
import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { buttons, fields } from "../design-system/styles/controls.ts";
import {
  ApiError,
  apiAuthMethods,
  apiChangePassword,
  apiSetPassword,
  apiUnlinkMethod,
  oauthStartUrl,
} from "../game/core/api.ts";
import { providerLabels, takeUrlOutcome } from "../game/core/auth-errors.ts";
import { renderPlayerChip } from "../game/engine/ui.ts";
import { navigate, paths } from "../game/core/router.ts";
import {
  createProfile,
  currentAccount,
  currentProfile,
  deleteAccount,
  deleteProfile,
  hasProfile,
  isAuthed,
  profileList,
  renameProfile,
} from "../game/core/session.ts";
import type { AuthMethodsPayload, AuthProvider } from "../game/core/types.ts";
import "../design-system/components/gq-message.ts";
import "../design-system/components/gq-tabs.ts";
import "./components/gq-page.ts";

/** Which sub-page of the account is showing; the router sets it from the URL. */
export type AccountTab = "profiles" | "connections" | "delete";

/** The tab strip, in order. */
const TABS: { key: AccountTab; path: string; label: string }[] = [
  { key: "profiles", path: paths.account, label: "👤 Profils" },
  { key: "connections", path: paths.accountConnections, label: "🔑 Connexions" },
  { key: "delete", path: paths.accountDelete, label: "🗑 Supprimer" },
];

/** Human date for the "added on …" line. */
const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/** Same wording as the API's `invalid_credentials` on PUT /account/password. */
const WRONG_CURRENT_PASSWORD =
  "Mot de passe actuel incorrect : le mot de passe n'a pas été changé.";

@customElement("gq-account")
export class GqAccount extends LitElement {
  static override styles = [
    base,
    buttons,
    fields,
    css`
      .hint {
        font-size: 12px;
        color: var(--muted);
        margin: 0 0 10px;
      }
      .hint b {
        color: var(--text);
      }
      /* Feedback sits between the tab strip and the panel it belongs to. */
      gq-message[kind="error"],
      gq-message[kind="notice"] {
        margin-bottom: 14px;
      }

      /* Sign-in methods: one row per way into the account. */
      .method-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 6px 0 10px;
      }
      .method-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 11px 14px;
        border-radius: 12px;
        background: var(--panel-2);
        border: 1px solid transparent;
      }
      .mname {
        font-weight: 600;
      }
      .mmeta {
        color: var(--muted);
        font-size: 12px;
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .method-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 14px;
        margin-bottom: 6px;
      }

      /* Profiles: one row each, renamed in place. */
      .profile-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 8px;
      }
      .profile-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border: 1px solid var(--line);
        border-radius: 10px;
        background: var(--panel-2);
      }
      .profile-avatar {
        font-size: 16px;
        line-height: 1;
      }
      .profile-name {
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .tick {
        color: var(--accent);
      }
      /* Push the actions to the right of the row (the name grows, the buttons
         don't). */
      .profile-row button:first-of-type {
        margin-left: auto;
      }
      .profile-row .field {
        flex: 1;
        min-width: 0;
      }
    `,
  ];

  @property() tab: AccountTab = "profiles";
  /** Id of the profile being renamed inline, or null. */
  @state() private editing: string | null = null;
  @state() private adding = false;
  @state() private error: string | null = null;
  /** Success line, e.g. after coming back from a link flow. */
  @state() private notice: string | null = null;
  /** null until the methods have loaded — and after a load that failed. */
  @state() private auth: AuthMethodsPayload | null = null;
  @state() private methodsLoaded = false;
  /** Which password form is open: set a first one, or change the existing one. */
  @state() private passwordForm: "set" | "change" | null = null;
  /** The tab of the previous render, to detect a switch (null before the first). */
  private shown: AccountTab | null = null;

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A link / reauth round-trip reports its outcome in the query string.
    const outcome = takeUrlOutcome(this.tabPath());
    if (outcome?.kind === "error") this.error = outcome.message;
    if (outcome?.kind === "ok") this.notice = outcome.message;
    await this.loadMethods();
  }

  // The router reuses this element across the three tabs and only updates `tab`,
  // so a switch closes whatever was open and drops the messages of the tab left.
  override willUpdate(_changed: PropertyValues<this>): void {
    if (this.shown !== null && this.shown !== this.tab) {
      this.editing = null;
      this.adding = false;
      this.passwordForm = null;
      this.error = null;
      this.notice = null;
    }
    this.shown = this.tab;
  }

  /** The URL of the tab showing — where a round-trip through an IdP comes back. */
  private tabPath(): string {
    return TABS.find((t) => t.key === this.tab)?.path ?? paths.account;
  }

  private async loadMethods(): Promise<void> {
    try {
      this.auth = await apiAuthMethods();
    } catch {
      this.auth = null;
    } finally {
      this.methodsLoaded = true;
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

  /** Send the visitor to confirm their identity, then come back to this tab. */
  private goConfirm(): void {
    navigate(`${paths.confirmIdentity}?next=${encodeURIComponent(this.tabPath())}`);
  }

  // ---- connections tab ----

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
          class="link danger"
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
      <form class="stack" @submit=${(e: Event) => void this.submitPassword(e)}>
        ${setting
          ? nothing
          : html`<input
              class="field"
              name="current"
              type="password"
              maxlength="200"
              placeholder="Mot de passe actuel"
              autocomplete="current-password"
              autofocus
            />`}
        <input
          class="field"
          name="password"
          type="password"
          maxlength="200"
          placeholder="Nouveau mot de passe (6 caractères minimum)"
          autocomplete="new-password"
          ?autofocus=${setting}
        />
        <input
          class="field"
          name="confirm"
          type="password"
          maxlength="200"
          placeholder="Confirmer le nouveau mot de passe"
          autocomplete="new-password"
        />
        <button class="primary" type="submit">
          ${setting ? "Définir le mot de passe" : "Changer le mot de passe"}
        </button>
        <button class="link" type="button" @click=${() => (this.passwordForm = null)}>
          Annuler
        </button>
      </form>
    `;
  }

  private renderConnections() {
    const auth = this.auth;
    if (!auth)
      return html`<gq-message kind="empty">
        ${this.methodsLoaded ? "Impossible de charger vos modes de connexion." : "Chargement…"}
      </gq-message>`;
    const hasPassword = auth.methods.some((m) => m.provider === "password");
    return html`
      <p class="hint">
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
                    class="link"
                    @click=${() =>
                      (location.href = oauthStartUrl(p, "link", paths.accountConnections))}
                  >
                    ＋ Lier ${providerLabels[p]}
                  </button>
                `,
              )}
              <button
                class="link"
                @click=${() => (this.passwordForm = hasPassword ? "change" : "set")}
              >
                ${hasPassword ? "🔑 Changer le mot de passe" : "＋ Définir un mot de passe"}
              </button>
            </div>
          `}
    `;
  }

  // ---- profiles tab ----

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
          <input
            class="field compact"
            name="name"
            type="text"
            maxlength="24"
            .value=${name}
            autofocus
          />
          <button class="link" type="submit">Enregistrer</button>
          <button class="link" type="button" @click=${() => (this.editing = null)}>Annuler</button>
        </form>
      `;
    const active = currentProfile()?.id === id;
    return html`
      <div class="profile-row">
        <span class="profile-avatar">👤</span>
        <span class="profile-name">${name}</span>
        ${active ? html`<span class="tick">✓</span>` : nothing}
        <button class="link" title="Renommer" @click=${() => (this.editing = id)}>
          ✏️ Renommer
        </button>
        <button
          class="link danger"
          title=${alone ? "Un compte garde au moins un profil" : "Supprimer ce profil"}
          ?disabled=${alone}
          @click=${() => void this.doDeleteProfile(id, name)}
        >
          🗑 Supprimer
        </button>
      </div>
    `;
  }

  private renderProfiles() {
    const profiles = profileList();
    const alone = profiles.length <= 1;
    return html`
      <p class="hint">
        Un profil par joueur : chacun garde ses parties, ses records et ses options.
      </p>
      <div class="profile-list">
        ${profiles.map((p) => this.renderProfile(p.id, p.name, alone))}
      </div>
      ${this.adding
        ? html`
            <form class="stack" @submit=${(e: Event) => void this.submitNew(e)}>
              <input
                class="field"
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
        : html`<button class="link" @click=${() => (this.adding = true)}>
            ＋ Nouveau profil
          </button>`}
    `;
  }

  // ---- delete tab ----

  private async doDelete(): Promise<void> {
    if (!confirm("Supprimer votre compte, tous ses profils et toutes leurs parties ?")) return;
    if (!(await this.run(deleteAccount))) return;
    navigate(isAuthed() ? paths.menu : paths.login);
  }

  private renderDelete() {
    const profiles = profileList();
    return html`
      <p class="hint">
        La suppression efface le compte
        <b>${currentAccount()?.email ?? ""}</b>, ses ${profiles.length}
        profil${profiles.length > 1 ? "s" : ""} et toutes leurs parties, records et options. Les
        scores disparaissent du classement. Cette action est définitive.
      </p>
      <button class="destructive" @click=${() => void this.doDelete()}>
        🗑 Supprimer mon compte et toutes les parties
      </button>
    `;
  }

  private renderTab() {
    switch (this.tab) {
      case "connections":
        return this.renderConnections();
      case "delete":
        return this.renderDelete();
      case "profiles":
        return this.renderProfiles();
    }
  }

  override render() {
    return html`
      <gq-page
        heading="⚙️ Mon compte"
        .sub=${html`Connecté avec <b>${currentAccount()?.email ?? ""}</b>`}
      >
        <gq-tabs
          .tabs=${TABS}
          current=${this.tab}
          @select=${(e: CustomEvent<string>) =>
            navigate(TABS.find((t) => t.key === e.detail)?.path ?? paths.account)}
        ></gq-tabs>
        ${this.notice ? html`<gq-message kind="notice">${this.notice}</gq-message>` : nothing}
        ${this.error ? html`<gq-message kind="error">${this.error}</gq-message>` : nothing}
        ${this.renderTab()}
      </gq-page>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-account": GqAccount;
  }
}
