// Where a deletion link lands: the screen that actually erases the account. The mail
// points here rather than at the backend, and that is the point of the whole flow —
// following the link is not the operation, saying yes on this screen is. A GET that
// deleted an account would be triggered by every link scanner that ever prefetched a
// message, and by every browser that prefetches a hovered link.
//
// So the token is read once on the way in and wiped from the address bar, the way
// every other outcome carried by a URL is (see core/errors.ts): it is a bearer
// credential, and the address bar is the one place it would survive a screenshot or
// a shared history.
//
// Nothing is checked before the screen is drawn — no pre-flight round-trip, same
// bargain as <gq-reset-password> — and nothing is read *about* the account either.
// The link may be opened on a device signed into nobody, or into somebody else; what
// disappears is the same sentence either way, and the mail already named the address.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import {
  type Failure,
  errorCode,
  formError,
  messageForCode,
  reportFailure,
} from "../core/errors.ts";
import { emit } from "../lib/dom.ts";
import { navigate, paths } from "../core/router.ts";
import { confirmAccountDeletion, isAuthed, stagePath } from "../core/session.ts";
import { toast } from "../design-system/components/gq-toast.ts";
import { cardText } from "./components/gq-card.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "../design-system/components/gq-message.ts";

/** The refusals that kill the link itself: nothing on this screen can fix them. */
const DEAD_CODES = new Set(["deletion_invalid", "deletion_expired"]);

@customElement("gq-delete-account")
export class GqDeleteAccount extends LitElement {
  static override styles = [
    base,
    cardText,
    css`
      /* What is about to go, item by item: a paragraph would let the eye slide over
         it, and this is the one screen where it must not. */
      /* Level 3 — the list of what disappears, each line crossed out by a mark
         hanging in its own indent. */
      :host {
        --gq-delete-item-indent: var(--gq-space-5xl);
        --gq-delete-mark-inset: var(--gq-space-2xs);
        --gq-delete-mark-color: var(--gq-color-danger-ink);
      }
      ul {
        margin: 0 0 var(--gq-space-4xl);
        padding: 0;
        list-style: none;
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-body-lg);
        text-align: left;
      }
      li {
        padding: var(--gq-space-2xs) 0 var(--gq-space-2xs) var(--gq-delete-item-indent);
        position: relative;
      }
      li::before {
        content: "—";
        position: absolute;
        left: var(--gq-delete-mark-inset);
        color: var(--gq-delete-mark-color);
      }
      gq-button {
        margin-bottom: var(--gq-space-lg);
      }
    `,
  ];

  @state() private failure: Failure | null = null;
  @state() private busy = false;
  /**
   * Why this link leads nowhere, when it doesn't: an absent token, or one the server
   * refused. Either way there is nothing left to confirm, and the button steps aside.
   */
  @state() private dead: string | null = null;

  /** The token, held here rather than in the URL — see the note at the top. */
  private token = "";

  override connectedCallback(): void {
    super.connectedCallback();
    this.token = new URLSearchParams(location.search).get("token") ?? "";
    if (this.token) history.replaceState({}, "", paths.confirmDelete);
    else this.dead = messageForCode("deletion_invalid");
  }

  private async confirm(): Promise<void> {
    this.busy = true;
    this.failure = null;
    try {
      await confirmAccountDeletion(this.token);
      // The account is gone; the header has to hear about it before anything else
      // draws, since it may have been showing that very account.
      emit(this, "gq-session-changed");
      // Signed in as the account that just went: there is nothing left to be signed
      // into, so the login screen says what happened. Signed in as *another* account
      // (the link was opened on a device somebody else uses), or as nobody: that
      // session is untouched, so the ladder decides where this device belongs and the
      // news is toasted rather than pinned to a screen it is not about.
      if (!isAuthed()) return navigate(`${paths.login}?deleted=1`);
      toast("Le compte a été supprimé.", "notice");
      navigate(stagePath());
    } catch (err) {
      const failure = reportFailure(err);
      if (DEAD_CODES.has(errorCode(err))) this.dead = failure?.message ?? null;
      else this.failure = failure;
    } finally {
      this.busy = false;
    }
  }

  override render() {
    return html`
      <gq-card>
        <h2>Supprimer le compte</h2>
        ${this.dead === null ? this.renderConfirm() : this.renderDead(this.dead)}
      </gq-card>
    `;
  }

  private renderConfirm() {
    const message = formError(this.failure);
    return html`
      <p>Dernière étape : cette suppression est définitive et rien ne peut être récupéré.</p>
      <ul>
        <li>Le compte et ses modes de connexion</li>
        <li>Tous ses profils</li>
        <li>Toutes leurs parties, leurs records et leurs options</li>
        <li>Leurs scores au classement</li>
      </ul>
      ${message ? html`<gq-message>${message}</gq-message>` : nothing}
      <gq-button variant="destructive" ?loading=${this.busy} @click=${() => void this.confirm()}>
        Supprimer définitivement
      </gq-button>
      <gq-link href=${isAuthed() ? paths.account : paths.login}>Annuler</gq-link>
    `;
  }

  private renderDead(message: string) {
    return html`
      <gq-message>${message}</gq-message>
      <p class="hint">Aucun compte n'a été supprimé par ce lien.</p>
      <gq-link href=${isAuthed() ? paths.accountDelete : paths.login}>
        ${isAuthed() ? "Retour à Mon compte" : "Retour à la connexion"}
      </gq-link>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-delete-account": GqDeleteAccount;
  }
}
