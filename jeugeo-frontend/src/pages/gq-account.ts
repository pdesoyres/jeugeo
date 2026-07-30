// "Mon compte" — a full page, not a dialog: it fills the overlay and is left
// through the header nav like any other page. It is split into four sub-pages,
// one per tab, each with its own URL: the profiles (default), the ways into the
// account (sign-in methods + password), the devices it is open on, and leaving —
// which from here means asking for the link that deletes it, never deleting.
//
// Signing out is deliberately absent: it lives in the header's profile menu.
//
// Every mutation in the "Connexions" tab needs a recent authentication — bar the
// password change, which asks for the current password and so carries its own. A 403
// reauth_required is not an error to show: it means "go confirm, then come
// back", so it routes to <gq-confirm>.
import { css, html, nothing, type PropertyValues } from "lit";
import { GqElement } from "../design-system/element.ts";
import { customElement, property, state } from "lit/decorators.js";
import { icon, iconStyles } from "../design-system/icons.ts";
import { fields } from "../design-system/styles/controls.ts";
import {
  apiAuthMethods,
  apiChangePassword,
  apiEndSession,
  apiRequestAccountDeletion,
  apiSessions,
  apiSetPassword,
  apiUnlinkMethod,
  oauthStartUrl,
} from "../core/api.ts";
import {
  type Failure,
  type FieldMap,
  errorCode,
  providerLabels,
  reportFailure,
  takeUrlOutcome,
} from "../core/errors.ts";
import { MIN_PASSWORD, passwordError, profileNameError } from "../core/validation.ts";
import { toast } from "../design-system/components/gq-toast.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import {
  createProfile,
  currentAccount,
  currentProfile,
  deleteProfile,
  hasProfile,
  loadSession,
  profileList,
  renameProfile,
  stage,
  stagePath,
} from "../core/session.ts";
import type { AuthMethodsPayload, AuthProvider, SessionDevice } from "../core/types.ts";
import { fieldValue, type GqInput } from "../design-system/components/gq-input.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-loading.ts";
import "../design-system/components/gq-message.ts";
import "../design-system/components/gq-tabs.ts";
import "./components/gq-page.ts";

/** Which sub-page of the account is showing; the router sets it from the URL. */
export type AccountTab = "profiles" | "connections" | "devices" | "delete";

/** The tab strip, in order — one URL each, so the strip is a strip of links. */
const TABS: { key: AccountTab; href: string; label: string }[] = [
  { key: "profiles", href: paths.account, label: "Profils" },
  { key: "connections", href: paths.accountConnections, label: "Connexions" },
  { key: "devices", href: paths.accountDevices, label: "Appareils" },
  { key: "delete", href: paths.accountDelete, label: "Supprimer" },
];

/** Human date for the "added on …" line. */
const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/**
 * "il y a 3 minutes" — when a device was last used, which is the one thing that tells
 * the phone in one's pocket from the one left at a friend's. An absolute date would
 * make the reader do the subtraction.
 */
const agoFmt = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
const AGO_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400_000],
  ["month", 30 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];
/**
 * What a device is called on the list: "Firefox sur Linux", or as much of it as the
 * server recognised. It sends the two halves apart precisely so the sentence can be
 * built here, in French — and says null rather than guessing, which is what
 * "Appareil inconnu" then stands for.
 */
function deviceName(device: SessionDevice): string {
  const { browser, platform } = device;
  if (browser && platform) return `${browser} sur ${platform}`;
  return browser ?? platform ?? "Appareil inconnu";
}

function ago(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  for (const [unit, ms] of AGO_UNITS)
    if (delta >= ms) return agoFmt.format(-Math.floor(delta / ms), unit);
  return "à l'instant";
}

/**
 * Which form a failure belongs to. This page draws several at once, so a message
 * says which one it is about, and lands there rather than at the top of the page,
 * out of sight of what the visitor is looking at. Inside that form, `Failure.field`
 * picks the field — see core/errors.ts for the rule.
 */
type ErrorSlot = "page" | "new-profile" | "password" | `rename:${string}`;

/** A failure, and the form of this page it is about. */
type SlotFailure = Failure & { at: ErrorSlot };

/**
 * A round-trip this page can have in flight. It names *which* one, not merely that
 * there is one: this page draws a dozen controls that each start a different call —
 * one "Retirer" per sign-in method, one "Supprimer" per profile — and a spinner is
 * only an answer when it appears on the control that was clicked.
 *
 * One at a time, which is why `run()` holds a single job rather than a set: the
 * control running says so, every other one stops answering. Two overlapping calls
 * would also leave this field describing whichever finished last.
 */
type Job =
  | "new-profile"
  | "password"
  | "request-deletion"
  | `rename:${string}`
  | `delete-profile:${string}`
  | `end-session:${string}`
  | `unlink:${AuthProvider}`;

/** Named here rather than left to the general copy: it says what did *not* happen. */
const WRONG_CURRENT_PASSWORD = "Mot de passe actuel incorrect.";

/** Changing a password: the only refusal is about the current one. */
const PASSWORD_FIELDS: FieldMap = {
  invalid_password: { field: "current", message: WRONG_CURRENT_PASSWORD },
};

/** Naming a profile, on creation as on rename. */
const PROFILE_FIELDS: FieldMap = { profile_name_taken: "name" };

@customElement("gq-account")
export class GqAccount extends GqElement {
  static override styles = [
    iconStyles,
    fields,
    css`
      /* Level 3 — the two lists this screen is mostly made of, and the shape a
         form takes inside a panel rather than at the foot of a card. */
      :host {
        --gq-account-row-padding: var(--gq-pad-row);
        --gq-account-row-radius: var(--gq-radius-3xl);
        --gq-account-row-bg: var(--gq-color-surface-raised);
        --gq-account-row-border-color: var(--gq-color-border-subtle);
        --gq-account-profile-radius: var(--gq-radius-2xl);
        --gq-account-profile-padding: var(--gq-space-sm) var(--gq-space-md);
        --gq-account-profile-border-color: var(--gq-color-border);
        --gq-account-action-padding: var(--gq-space-lg) var(--gq-space-3xl);
      }
      .hint {
        font-size: var(--gq-font-size-small);
        color: var(--gq-color-text-muted);
        margin: 0 0 var(--gq-space-md);
      }
      .hint b {
        color: var(--gq-color-text);
      }
      /* Page-level feedback sits between the tab strip and the panel it belongs
         to; the messages a form owns are placed by that form (see below). */
      gq-message[kind="error"],
      gq-message[kind="notice"] {
        margin-bottom: var(--gq-space-xl);
      }
      form gq-message {
        margin-bottom: 0;
      }

      /* Two lists of the same shape: one row per way into the account, and one per
         device already in. Same thing said twice — a name, its details, an action. */
      .method-list,
      .device-list {
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-sm);
        margin: var(--gq-space-xs) 0 var(--gq-space-md);
      }
      .method-row,
      .device-row {
        display: flex;
        align-items: center;
        gap: var(--gq-space-md);
        padding: var(--gq-account-row-padding);
        border-radius: var(--gq-account-row-radius);
        background: var(--gq-account-row-bg);
        border: var(--gq-border-width) solid var(--gq-account-row-border-color);
      }
      .mname {
        font-weight: var(--gq-font-weight-semibold);
      }
      .mmeta {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-small);
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .method-actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gq-space-2xs) var(--gq-space-xl);
        margin-bottom: var(--gq-space-xs);
      }

      /* Profiles: one row each, renamed in place. */
      .profile-list {
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-2xs);
        margin-bottom: var(--gq-space-sm);
      }
      .profile-row {
        display: flex;
        /* Wrapping is for the failure line of a rename: it takes the row's full
           width and sits under the field it is about. */
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gq-space-sm);
        padding: var(--gq-account-profile-padding);
        border: var(--gq-border-width) solid var(--gq-account-profile-border-color);
        border-radius: var(--gq-account-profile-radius);
        background: var(--gq-account-row-bg);
      }
      .profile-row gq-message {
        flex-basis: 100%;
      }
      .profile-avatar {
        font-size: var(--gq-font-size-control);
        line-height: var(--gq-line-height-flat);
      }
      .profile-name {
        font-weight: var(--gq-font-weight-semibold);
        overflow-wrap: anywhere;
      }
      /* The mark is the whole of what this says, so it centres on the row rather
         than sitting on a text baseline it has no text to share. */
      .tick {
        display: inline-flex;
        color: var(--gq-color-accent-ink);
      }
      /* Push the actions to the right of the row (the name grows, they don't).
         While renaming, the field takes the space instead. */
      .profile-row gq-link:first-of-type {
        margin-left: auto;
      }
      .profile-row gq-input {
        flex: 1;
        min-width: 0;
      }
      /* The creation form stands open at all times, so its field says what it is
         — untitled, it would read as one more row of the list. Label, field, then
         the button under them: the same shape as every other form here, and the
         only one that survives a message appearing under the field. */
      .new-profile {
        display: flex;
        flex-direction: column;
        align-items: start;
        gap: var(--gq-space-sm);
        margin-bottom: var(--gq-space-lg);
      }
      .new-profile gq-input {
        align-self: stretch;
      }
      /* What a form ends on: the action, and the way out beside it. Both take the
         width of their label — the full-width primary is for the foot of a card,
         not for a panel where these forms are one part among several. */
      .form-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gq-space-xl);
      }
      .new-profile gq-button,
      .form-actions gq-button {
        margin-top: 0;
      }
      .new-profile gq-button::part(control),
      .form-actions gq-button::part(control) {
        padding: var(--gq-account-action-padding);
      }
    `,
  ];

  @property() tab: AccountTab = "profiles";
  /** Id of the profile being renamed inline, or null. */
  @state() private editing: string | null = null;
  /** The one failure showing, with the form it belongs to; null when all is well. */
  @state() private failure: SlotFailure | null = null;
  /** The round-trip in flight, or null (see {@link Job}). */
  @state() private job: Job | null = null;
  /** Success line, e.g. after coming back from a link flow. */
  @state() private notice: string | null = null;
  /** null until the methods have loaded — and after a load that failed. */
  @state() private auth: AuthMethodsPayload | null = null;
  @state() private methodsLoaded = false;
  /** The open sessions, same convention: null both before and after a failed load. */
  @state() private devices: SessionDevice[] | null = null;
  @state() private devicesLoaded = false;
  /** Whether the list has been asked for — not the same as it having arrived. */
  private devicesRequested = false;
  /** Which password form is open: set a first one, or change the existing one. */
  @state() private passwordForm: "set" | "change" | null = null;
  /** The tab of the previous render, to detect a switch (null before the first). */
  private shown: AccountTab | null = null;
  /** Set by `?new` — arriving here to create a profile, not just to look. */
  private focusNew = false;

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A link / reauth round-trip reports its outcome in the query string.
    const outcome = takeUrlOutcome(this.tabPath());
    if (outcome?.kind === "error") this.fail("page", null, outcome.message);
    if (outcome?.kind === "ok") this.notice = outcome.message;
    // Came from the header's "＋ Nouveau profil": the form is already open, so
    // there is nothing to unfold — only the caret to put in it. Wipe the marker
    // from the address bar, it has said all it had to say.
    this.focusNew = new URLSearchParams(location.search).has("new");
    if (this.focusNew) history.replaceState({}, "", paths.account);
    // Two independent round-trips, so they go together.
    await Promise.all([this.loadMethods(), this.refreshSession()]);
  }

  /**
   * Re-read the session from the server on the way in — same reason as the profile
   * picker (see <gq-profiles>): the profile list rides inside the session payload,
   * so the mirror only knows what this client did, and this page draws that list.
   * A round-trip on entry is what makes it authoritative rather than merely likely.
   */
  private async refreshSession(): Promise<void> {
    await loadSession();
    emit(this, "gq-session-changed");
    // Signed out, deleted elsewhere, an e-mail left unproved: this page only exists
    // at the top of the ladder, so anything else routes away.
    if (stage() !== "ok") return void navigate(stagePath());
    this.requestUpdate(); // the tabs read profileList(), not a reactive field
  }

  override updated(): void {
    if (!this.focusNew || this.tab !== "profiles") return;
    this.focusNew = false;
    void this.focusNewProfile();
  }

  /**
   * Put the caret in the creation field. The wait is not decoration: the field is
   * light DOM slotted into <gq-page>, and until *that* element has rendered its
   * own shadow root there is no slot to assign it to — an unassigned node has no
   * box, and focus() on it does nothing at all.
   */
  private async focusNewProfile(): Promise<void> {
    await this.renderRoot.querySelector("gq-page")?.updateComplete;
    this.renderRoot.querySelector<GqInput>("#new-profile")?.focus();
  }

  // The router reuses this element across the four tabs and only updates `tab`,
  // so a switch closes whatever was open and drops the messages of the tab left.
  override willUpdate(_changed: PropertyValues<this>): void {
    if (this.shown !== null && this.shown !== this.tab) {
      this.editing = null;
      this.passwordForm = null;
      this.failure = null;
      this.notice = null;
    }
    this.shown = this.tab;
    // The devices are asked for when their tab is first shown, not on the way into
    // the page: three tabs out of four never draw them, and "Utilisé il y a 3 minutes"
    // read from a list fetched ten minutes ago would be a lie.
    if (this.tab === "devices" && !this.devicesRequested) void this.loadDevices();
  }

  /** The URL of the tab showing — where a round-trip through an IdP comes back. */
  private tabPath(): string {
    return TABS.find((t) => t.key === this.tab)?.href ?? paths.account;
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

  private async loadDevices(): Promise<void> {
    // Marked as asked for straight away — this is called from willUpdate, which runs
    // again before the answer lands — and as *loaded* only once it has, since that is
    // what tells "still coming" from "could not be fetched".
    this.devicesRequested = true;
    try {
      this.devices = (await apiSessions()).sessions;
    } catch {
      this.devices = null;
    } finally {
      this.devicesLoaded = true;
    }
  }

  /** Refuse something ourselves, without asking the API. */
  private fail(at: ErrorSlot, field: string | null, message: string): void {
    this.failure = { at, field, message };
  }

  /** Whether anything is in flight — what makes every other control stand still. */
  private get waiting(): boolean {
    return this.job !== null;
  }

  /**
   * Run a session mutation as the named `job`, refresh the header, and place
   * whatever it refuses: under the field `blame` names, else in the form `at` names,
   * else — for anything general — in a toast, which leaves this page with nothing to
   * show.
   *
   * Being the one door every mutation of this page goes through, it is also the one
   * place that knows something is being waited for: `job` is what the control that
   * started it reads to say so.
   */
  private async run(
    job: Job,
    action: () => Promise<void>,
    at: ErrorSlot = "page",
    blame: FieldMap = {},
  ): Promise<boolean> {
    this.failure = null;
    this.job = job;
    try {
      await action();
      emit(this, "gq-session-changed");
      return true;
    } catch (err) {
      // Stale authentication: not a failure, an intermediate step.
      if (errorCode(err) === "reauth_required") {
        this.goConfirm();
        return false;
      }
      const failure = reportFailure(err, blame);
      this.failure = failure && { ...failure, at };
      return false;
    } finally {
      this.job = null;
    }
  }

  /** The failure line of a form: the one showing, when it belongs to no field of it. */
  private renderError(at: ErrorSlot) {
    const f = this.failure;
    return f && f.at === at && f.field === null
      ? html`<gq-message kind="error">${f.message}</gq-message>`
      : nothing;
  }

  /** The message a given field of a given form carries, if it is the one showing. */
  private errorFor(at: ErrorSlot, field: string): string | null {
    const f = this.failure;
    return f && f.at === at && f.field === field ? f.message : null;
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
      await this.run(`unlink:${provider}`, async () => {
        this.auth = await apiUnlinkMethod(provider);
      })
    )
      this.notice = `${label} a été retiré de votre compte.`;
  }

  private async submitPassword(e: Event): Promise<void> {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const setting = this.passwordForm === "set";
    const current = fieldValue(form, "current");
    // Under 6 characters the server would only answer `validation_error` — and no
    // password that short exists anyway, so name the real problem here.
    if (!setting && current.length < MIN_PASSWORD)
      return this.fail(
        "password",
        "current",
        current ? WRONG_CURRENT_PASSWORD : "Saisissez votre mot de passe actuel.",
      );
    const password = fieldValue(form, "password");
    const badPassword = passwordError(password, "Nouveau mot de passe");
    if (badPassword) return this.fail("password", "password", badPassword);
    if (fieldValue(form, "confirm") !== password)
      return this.fail(
        "password",
        "confirm",
        "Les deux nouveaux mots de passe ne correspondent pas.",
      );

    this.notice = null;
    if (
      await this.run(
        "password",
        async () => {
          this.auth = setting
            ? await apiSetPassword(password)
            : await apiChangePassword(current, password);
        },
        "password",
        PASSWORD_FIELDS,
      )
    ) {
      // Toasted rather than shown as a notice on the page: the form the click came
      // from closes on success, so there is nothing left where the eye was — and
      // the panel underneath looks exactly as it did before.
      this.passwordForm = null;
      toast(setting ? "Mot de passe défini." : "Mot de passe modifié.", "notice");
    }
  }

  private renderMethod(provider: AuthProvider, meta: string, canRemove: boolean) {
    return html`
      <div class="method-row">
        <span class="mname">${providerLabels[provider]}</span>
        <span class="mmeta">${meta}</span>
        <gq-link
          danger
          title=${canRemove
            ? "Retirer ce mode de connexion"
            : "Un compte garde au moins un mode de connexion"}
          ?loading=${this.job === `unlink:${provider}`}
          ?disabled=${!canRemove || this.waiting}
          @click=${() => void this.doUnlink(provider)}
        >
          Retirer
        </gq-link>
      </div>
    `;
  }

  /** Open (or close, with null) the password form, dropping its stale failure. */
  private openPasswordForm(which: "set" | "change" | null): void {
    this.passwordForm = which;
    this.failure = null;
  }

  private renderPasswordForm() {
    const setting = this.passwordForm === "set";
    return html`
      <form class="stack" @submit=${(e: Event) => void this.submitPassword(e)}>
        ${setting
          ? nothing
          : html`<gq-input
              name="current"
              label="Mot de passe actuel"
              type="password"
              maxlength="200"
              autocomplete="current-password"
              .error=${this.errorFor("password", "current")}
              autofocus
            ></gq-input>`}
        <gq-input
          name="password"
          label="Nouveau mot de passe (${MIN_PASSWORD} caractères minimum)"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          .error=${this.errorFor("password", "password")}
          ?autofocus=${setting}
        ></gq-input>
        <gq-input
          name="confirm"
          label="Confirmer le nouveau mot de passe"
          type="password"
          maxlength="200"
          autocomplete="new-password"
          .error=${this.errorFor("password", "confirm")}
        ></gq-input>
        ${this.renderError("password")}
        <div class="form-actions">
          <gq-button variant="primary" type="submit" ?loading=${this.job === "password"}>
            ${setting ? "Définir le mot de passe" : "Changer le mot de passe"}
          </gq-button>
          <gq-link ?disabled=${this.waiting} @click=${() => this.openPasswordForm(null)}>
            Annuler
          </gq-link>
        </div>
      </form>
    `;
  }

  private renderConnections() {
    const auth = this.auth;
    // `auth` is null both before the methods arrive and after a load that failed —
    // two different things to say, and only one of them is a wait.
    if (!auth)
      return this.methodsLoaded
        ? html`<gq-message kind="empty">
            Impossible de charger vos modes de connexion.
          </gq-message>`
        : html`<gq-loading></gq-loading>`;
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
                  <gq-link external href=${oauthStartUrl(p, "link", paths.accountConnections)}>
                    ${icon("plus")} Lier ${providerLabels[p]}
                  </gq-link>
                `,
              )}
              <gq-link @click=${() => this.openPasswordForm(hasPassword ? "change" : "set")}>
                ${hasPassword
                  ? html`${icon("key")} Changer le mot de passe`
                  : html`${icon("plus")} Définir un mot de passe`}
              </gq-link>
            </div>
          `}
    `;
  }

  // ---- devices tab ----
  // The other half of a session being revocable: seeing what is open, and closing
  // what one doesn't recognise. The row for this very device carries no button —
  // signing out is the header's job, and it is the one place it lives.

  private async doEndSession(device: SessionDevice): Promise<void> {
    if (!confirm(`Déconnecter ${deviceName(device)} ? Cet appareil devra se reconnecter.`)) return;
    this.notice = null;
    if (
      await this.run(`end-session:${device.id}`, async () => {
        this.devices = (await apiEndSession(device.id)).sessions;
      })
    )
      this.notice = "Cet appareil a été déconnecté.";
  }

  private renderDevice(device: SessionDevice) {
    // The IP is the tie-breaker when two devices describe themselves the same way,
    // so it is shown — but after what one actually recognises.
    const meta = [device.ip, `Utilisé ${ago(device.lastSeenAt)}`].filter(Boolean).join(" · ");
    return html`
      <div class="device-row">
        <span class="mname">${deviceName(device)}</span>
        <span class="mmeta">${meta}</span>
        ${device.current
          ? html`<span class="tick" title="La session que vous utilisez">
              ${icon("check")} Cet appareil
            </span>`
          : html`<gq-link
              danger
              title="Fermer cette session"
              ?loading=${this.job === `end-session:${device.id}`}
              ?disabled=${this.waiting}
              @click=${() => void this.doEndSession(device)}
            >
              ${icon("logout")} Déconnecter
            </gq-link>`}
      </div>
    `;
  }

  private renderDevices() {
    // null both before the list arrives and after a load that failed — two different
    // things to say, and only one of them is a wait.
    if (!this.devices)
      return this.devicesLoaded
        ? html`<gq-message kind="empty">Impossible de charger vos appareils.</gq-message>`
        : html`<gq-loading></gq-loading>`;
    return html`
      <p class="hint">
        Les appareils sur lesquels ce compte est connecté. Un que vous ne reconnaissez pas ?
        Déconnectez-le, puis <b>changez votre mot de passe</b> pour qu'il ne puisse pas revenir.
      </p>
      <div class="device-list">${this.devices.map((d) => this.renderDevice(d))}</div>
    `;
  }

  // ---- profiles tab ----

  private async doDeleteProfile(id: string, name: string): Promise<void> {
    if (!confirm(`Supprimer le profil « ${name} » et toutes ses parties ? Action irréversible.`))
      return;
    if (!(await this.run(`delete-profile:${id}`, () => deleteProfile(id)))) return;
    // Deleting the profile that was playing leaves the session without one.
    if (!hasProfile()) navigate(paths.profiles);
  }

  /** Open (or close, with null) the inline rename of a profile. */
  private startRename(id: string | null): void {
    this.editing = id;
    // The failure of the rename left behind would have nowhere to show.
    this.failure = null;
  }

  private async submitRename(e: Event, id: string): Promise<void> {
    e.preventDefault();
    const at: ErrorSlot = `rename:${id}`;
    const name = fieldValue(e.target as HTMLFormElement, "name").trim();
    const badName = profileNameError(name);
    if (badName) return this.fail(at, "name", badName);
    if (await this.run(`rename:${id}`, () => renameProfile(id, name), at, PROFILE_FIELDS))
      this.editing = null;
  }

  private async submitNew(e: Event): Promise<void> {
    e.preventDefault();
    const name = fieldValue(e.target as HTMLFormElement, "name").trim();
    const badName = profileNameError(name);
    if (badName) return this.fail("new-profile", "name", badName);
    // a new profile takes over: go play as it
    if (await this.run("new-profile", () => createProfile(name), "new-profile", PROFILE_FIELDS))
      navigate(paths.menu);
  }

  private renderProfile(id: string, name: string, alone: boolean) {
    if (this.editing === id)
      return html`
        <form class="profile-row" @submit=${(e: Event) => void this.submitRename(e, id)}>
          <gq-input
            compact
            name="name"
            label="Nouveau pseudo"
            maxlength="24"
            .value=${name}
            .error=${this.errorFor(`rename:${id}`, "name")}
            autofocus
          ></gq-input>
          <gq-link type="submit" ?loading=${this.job === `rename:${id}`}>Enregistrer</gq-link>
          <gq-link ?disabled=${this.waiting} @click=${() => this.startRename(null)}>
            Annuler
          </gq-link>
          ${this.renderError(`rename:${id}`)}
        </form>
      `;
    const active = currentProfile()?.id === id;
    return html`
      <div class="profile-row">
        <span class="profile-avatar">${icon("user")}</span>
        <span class="profile-name">${name}</span>
        ${active ? html`<span class="tick">${icon("check", "Profil actif")}</span>` : nothing}
        <gq-link title="Renommer" ?disabled=${this.waiting} @click=${() => this.startRename(id)}>
          ${icon("pencil")} Renommer
        </gq-link>
        <gq-link
          danger
          title=${alone ? "Un compte garde au moins un profil" : "Supprimer ce profil"}
          ?loading=${this.job === `delete-profile:${id}`}
          ?disabled=${alone || this.waiting}
          @click=${() => void this.doDeleteProfile(id, name)}
        >
          ${icon("trash")} Supprimer
        </gq-link>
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
      <form class="new-profile" @submit=${(e: Event) => void this.submitNew(e)}>
        <gq-input
          id="new-profile"
          name="name"
          label="Nouveau profil"
          maxlength="24"
          placeholder="Pseudo du nouveau joueur"
          autocomplete="nickname"
          .error=${this.errorFor("new-profile", "name")}
        ></gq-input>
        ${this.renderError("new-profile")}
        <gq-button variant="primary" type="submit" ?loading=${this.job === "new-profile"}>
          Créer le profil
        </gq-button>
      </form>
    `;
  }

  // ---- delete tab ----
  // Nothing is destroyed from here: this tab asks for a link, and the link is what
  // deletes (see <gq-delete-account>). Which is why the button no longer opens a
  // confirm() — there is nothing to confirm yet, and the mail explains itself far
  // better than a browser dialog does.

  private async requestDeletion(): Promise<void> {
    this.notice = null;
    let email = "";
    if (
      await this.run("request-deletion", async () => {
        email = (await apiRequestAccountDeletion()).email;
      })
    )
      this.notice = `Un lien de confirmation vient de partir vers ${email}. Ouvrez-le pour supprimer définitivement le compte : rien n'est supprimé tant qu'il n'a pas été suivi.`;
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
      <p class="hint">
        Pour éviter qu'elle parte d'un appareil resté ouvert, elle se confirme depuis votre boîte
        mail : nous envoyons un lien à <b>${currentAccount()?.email ?? ""}</b>, valable 30 minutes.
        Tant que ce lien n'est pas suivi, rien n'est supprimé.
      </p>
      <gq-button
        variant="destructive"
        ?loading=${this.job === "request-deletion"}
        ?disabled=${this.waiting}
        @click=${() => void this.requestDeletion()}
      >
        ${icon("mail")} Recevoir le lien de suppression
      </gq-button>
    `;
  }

  private renderTab() {
    switch (this.tab) {
      case "connections":
        return this.renderConnections();
      case "devices":
        return this.renderDevices();
      case "delete":
        return this.renderDelete();
      case "profiles":
        return this.renderProfiles();
    }
  }

  override render() {
    return html`
      <gq-page
        icon="gear"
        heading="Mon compte"
        .sub=${html`Connecté avec <b>${currentAccount()?.email ?? ""}</b>`}
      >
        <gq-tabs aria-label="Sections de votre compte" .tabs=${TABS} current=${this.tab}></gq-tabs>
        ${this.notice ? html`<gq-message kind="notice">${this.notice}</gq-message>` : nothing}
        ${this.renderError("page")} ${this.renderTab()}
      </gq-page>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-account": GqAccount;
  }
}
