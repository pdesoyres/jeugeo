// "Vérifiez votre boîte mail" — the screen an account waits on between claiming an
// address and proving it. Blocking like <gq-claim-email>, and for the same reason:
// the address is the account's key, so until someone has followed the link sent to
// it the API refuses every game route with `email_unverified`.
//
// There are only three ways off it, and all three are here: follow the link (which
// comes back through the backend, not through this screen), have another one sent,
// or say the address was wrong and give a different one. Linking a Google/GitHub
// account is a fourth way in disguise — the provider vouches for an address itself,
// which settles the question with no mailbox involved.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { fields } from "../design-system/styles/controls.ts";
import { apiProviders } from "../core/api.ts";
import {
  type Failure,
  type FieldMap,
  errorCode,
  fieldError,
  formError,
  reportFailure,
  takeUrlOutcome,
} from "../core/errors.ts";
import { emailError } from "../core/validation.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import {
  loadSession,
  logout,
  pendingEmail,
  resendVerification,
  setEmail,
  stagePath,
} from "../core/session.ts";
import type { AuthProvider } from "../core/types.ts";
import { cardText } from "./components/gq-card.ts";
import { fieldValue } from "../design-system/components/gq-input.ts";
import { toast } from "../design-system/components/gq-toast.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";
import "./components/gq-provider-buttons.ts";

/** The correction form has one field, so what the API can refuse is about it. */
const EMAIL_FIELDS: FieldMap = { email_taken: "email" };

/**
 * The round-trips this screen can start. It holds *which* one rather than merely
 * that there is one, because it offers four buttons and a spinner on the wrong one
 * would answer a question nobody asked.
 */
type Job = "recheck" | "resend" | "correct" | "logout";

@customElement("gq-verify-email")
export class GqVerifyEmail extends LitElement {
  static override styles = [
    base,
    fields,
    cardText,
    css`
      /* The address is what this whole screen is about: it has to be readable at a
         glance, and wrap rather than widen the card. */
      .address {
        font-weight: var(--gq-font-weight-bold);
        overflow-wrap: anywhere;
      }
      /* Two buttons and no form to hold them: the same shape form.stack gives the
         screens that do have one. */
      .actions {
        display: flex;
        flex-direction: column;
        gap: var(--gq-space-md);
        margin-bottom: var(--gq-space-lg);
      }
    `,
  ];

  @state() private failure: Failure | null = null;
  @state() private notice: string | null = null;
  /** What is in flight, or null — one at a time (see {@link Job}). */
  @state() private busy: Job | null = null;
  /** Whether the "wrong address" form is unfolded. Closed is the common case. */
  @state() private correcting = false;
  @state() private providers: AuthProvider[] = [];

  override async connectedCallback(): Promise<void> {
    super.connectedCallback();
    // A refused activation link lands here (the backend redirects rather than
    // answering a body nobody would render), as does a failed IdP round-trip.
    const outcome = takeUrlOutcome(paths.verifyEmail);
    if (outcome?.kind === "error") this.failure = { field: null, message: outcome.message };
    if (outcome?.kind === "ok") this.notice = outcome.message;
    try {
      this.providers = (await apiProviders()).providers;
    } catch {
      this.providers = []; // no buttons rather than a broken screen
    }
  }

  private async resend(): Promise<void> {
    this.busy = "resend";
    this.failure = null;
    this.notice = null;
    try {
      await resendVerification();
      this.notice = `Un nouveau lien vient de partir vers ${pendingEmail() ?? "votre adresse"}.`;
    } catch (err) {
      this.failure = reportFailure(err);
    } finally {
      this.busy = null;
    }
  }

  /** Give a different address: the old one is dropped, a new link goes out. */
  private async correct(e: Event): Promise<void> {
    e.preventDefault();
    const email = fieldValue(e.target as HTMLFormElement, "email").trim();
    const bad = emailError(email);
    if (bad) return void (this.failure = { field: "email", message: bad });

    this.busy = "correct";
    this.failure = null;
    this.notice = null;
    try {
      await setEmail(email);
      emit(this, "gq-session-changed");
      this.correcting = false;
      this.notice = `Un lien d'activation vient de partir vers ${email}.`;
    } catch (err) {
      // A stale authentication is not a failure but an intermediate step: the address
      // named here becomes the account's key, so the API asks who is typing before it
      // takes it. Confirm, and this screen is where it comes back to — the same detour
      // the Google/GitHub buttons below already make.
      if (errorCode(err) === "reauth_required") this.goConfirm();
      else this.failure = reportFailure(err, EMAIL_FIELDS);
    } finally {
      this.busy = null;
    }
  }

  /** Send the visitor to confirm their identity, then come back here to correct. */
  private goConfirm(): void {
    navigate(`${paths.confirmIdentity}?next=${encodeURIComponent(paths.verifyEmail)}`);
  }

  /**
   * Already confirmed elsewhere? Re-probing the session is all it takes — the
   * shell's ladder then routes on by itself, since this screen only exists while
   * the address is unproved.
   */
  private async recheck(): Promise<void> {
    this.busy = "recheck";
    // loadSession() reports nothing: a probe that fails reads as signed out, and
    // the ladder then says so itself. Wherever it lands is the honest answer.
    await loadSession();
    this.busy = null;
    emit(this, "gq-session-changed");
    const next = stagePath();
    if (next === paths.verifyEmail) toast("Cette adresse n'est pas encore confirmée.", "error");
    else navigate(next);
  }

  private async doLogout(): Promise<void> {
    this.busy = "logout";
    try {
      await logout();
    } finally {
      this.busy = null;
    }
    emit(this, "gq-session-changed");
    navigate(paths.login);
  }

  override render() {
    const address = pendingEmail() ?? "";
    const message = formError(this.failure);
    // One round-trip at a time: whatever is not the one running stops answering.
    const waiting = this.busy !== null;
    return html`
      <gq-card>
        <h2>Vérifiez votre boîte mail</h2>
        <p>
          Un lien d'activation est parti vers <span class="address">${address}</span>. Ouvrez-le
          pour confirmer que cette adresse est bien la vôtre.
        </p>
        ${message ? html`<gq-message>${message}</gq-message>` : nothing}
        ${this.notice ? html`<gq-message kind="notice">${this.notice}</gq-message>` : nothing}
        <div class="actions">
          <gq-button
            variant="primary"
            ?loading=${this.busy === "recheck"}
            ?disabled=${waiting}
            @click=${() => void this.recheck()}
          >
            J'ai confirmé mon adresse
          </gq-button>
          <gq-button
            ?loading=${this.busy === "resend"}
            ?disabled=${waiting}
            @click=${() => void this.resend()}
          >
            Renvoyer l'e-mail
          </gq-button>
        </div>
        <p class="hint">
          Le lien est valable une heure. Rien reçu au bout de quelques minutes ? Regardez dans les
          indésirables, puis demandez-en un nouveau.
        </p>
        ${this.correcting
          ? html`
              <form class="stack" @submit=${(e: Event) => void this.correct(e)}>
                <gq-input
                  name="email"
                  label="Nouvelle adresse e-mail"
                  type="email"
                  maxlength="200"
                  autocomplete="email"
                  value=${address}
                  .error=${fieldError(this.failure, "email")}
                  autofocus
                ></gq-input>
                <gq-button
                  variant="primary"
                  type="submit"
                  ?loading=${this.busy === "correct"}
                  ?disabled=${waiting}
                >
                  Envoyer le lien à cette adresse
                </gq-button>
              </form>
            `
          : html`<gq-link @click=${() => (this.correcting = true)}>
              Ce n'est pas la bonne adresse ?
            </gq-link>`}
        <gq-provider-buttons
          separator
          .providers=${this.providers}
          intent="link"
          next=${paths.verifyEmail}
        >
          <p class="hint">
            Ou liez un compte Google ou GitHub : son adresse est déjà vérifiée chez eux, elle
            deviendra celle de votre compte et vous entrerez tout de suite.
          </p>
        </gq-provider-buttons>
        <gq-link
          ?loading=${this.busy === "logout"}
          ?disabled=${waiting}
          @click=${() => void this.doLogout()}
        >
          Se déconnecter
        </gq-link>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-verify-email": GqVerifyEmail;
  }
}
