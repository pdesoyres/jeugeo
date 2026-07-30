// The machinery behind <gq-button> and <gq-link>: one control that is a <button>
// when it acts and an <a> when it navigates. Not a custom element itself — the
// two components below it are.
//
// Why a component, when everything else here styles native elements? Because
// "button or link?" was a decision every screen got wrong the same way: a <button>
// that calls navigate() is a link to nobody. No URL in the status bar, no
// middle-click, no ⌘-click, no "open in a new tab", no Enter-activates-a-link.
// Passing an `href` is all it takes to get the real element back, and the router
// picks the click up through the shadow boundary (its handler walks
// composedPath(), so an <a> inside a shadow root routes like any other).
//
// Submitting works too, through `type="submit"`: the control is form-associated,
// so it knows the form it sits in and asks it to submit — on a click, and on the
// Enter key, which needs a hand (see below). The fields themselves stay native and
// have to: an <input> slotted into a component leaves its <form>, and every form
// here reads `form.elements.namedItem(...)`.
//
// The control is exposed as part="control": the host is a bare box, and
// everything visual belongs to the part — padding included, so that the hit area
// is exactly what you see. A screen with a look of its own writes
// `gq-button::part(control) { … }` instead of styling a <button> it owns.
//
// Waiting is the control's business too, through `loading`: it is the control that
// was clicked, so it is the control that has to say the click was heard (see
// gq-spinner.ts, and the rule in CLAUDE.md).
import { css, html, LitElement, nothing, type CSSResultGroup } from "lit";
import { property } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { base } from "../styles/base.ts";
import "./gq-spinner.ts";

export class GqControl extends LitElement {
  /** Form-associated so that `type="submit"` can find its form (see below). */
  static formAssociated = true;

  /** Where it goes. Set → the control is an `<a>`; unset → a `<button>`. */
  @property() href: string | null = null;
  /** `submit` sends the form it sits in; `button` (the default) does nothing on its own. */
  @property() type: "button" | "submit" = "button";
  /** An `<a>` has no disabled state, so a disabled control is always a button. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /**
   * The round-trip this control started is still in flight: it shows a spinner
   * beside its label, and stops answering until the answer is in — one click on
   * "Créer le compte" must not become two accounts. Reflected, so a screen can
   * dress the waiting control (`gq-button[loading]::part(control) { … }`).
   *
   * The label stays: it is what says *what* is being waited for, which a spinner
   * standing in its place would take away.
   */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Leaves the app (the OAuth round-trip): the router has to let the click go. */
  @property({ type: Boolean }) external = false;
  /** This link points at the page being shown. */
  @property({ type: Boolean, reflect: true }) current = false;
  /** The role the control takes inside a widget — a `menuitem` of a `menu`. */
  @property({ attribute: "control-role" }) controlRole: string | null = null;

  private internals = this.attachInternals();
  /** The form this control is currently listening to, if any. */
  private boundForm: HTMLFormElement | null = null;

  static override styles: CSSResultGroup = [
    base,
    css`
      :host {
        /* Level 3 — what every control, dressed or bare, lets a theme name.
           The looks built on top (see gq-button.ts) add their own. */
        --gq-control-padding: 0;
        /* An icon and its label are one phrase, so every control sets the space
           between them once — here — rather than each screen doing it again.
           Named for the role and not for the cause: this used to be the
           *spinner's* gap, which is why it only existed while one was showing —
           and why every icon+label control in the app touched the moment the
           emojis it used to start with became <svg>s. */
        --gq-control-gap: var(--gq-icon-gap);
        --gq-control-gap-waiting: var(--gq-icon-gap-wide);
        --gq-control-disabled-opacity: 0.45;

        display: inline-flex;
      }
      :host([hidden]) {
        display: none;
      }
      /* Stripped bare: a control looks like whatever dresses it, and like nothing
         by default. It fills the host, so styling the part styles the whole
         clickable box — padding included. */
      .control {
        flex: 1;
        font: inherit;
        color: inherit;
        text-align: center;
        text-decoration: none;
        cursor: pointer;
        background: none;
        border: none;
        padding: var(--gq-control-padding);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--gq-control-gap);
      }
      .control:disabled {
        cursor: default;
      }
      /* A spinner takes more room than a glyph: it is the only thing on the
         control that moves, and at the icon's own gap it reads as attached to
         the first letter. */
      :host([loading]) .control {
        gap: var(--gq-control-gap-waiting);
      }
    `,
  ];

  /** The classes the subclass dresses the control with (its look). */
  protected get controlClass(): string {
    return "";
  }

  /** Both states in which the control stops answering: told to, or already busy. */
  private get inactive(): boolean {
    return this.disabled || this.loading;
  }

  /**
   * The href this control is willing to *be* a link to, or null.
   *
   * An `<a href>` is a navigation the browser performs on its own, and the router
   * only ever intercepts its own origin — so an href that resolves elsewhere leaves
   * the app whatever the screen thought it was drawing, carrying the app's look and
   * its URL as context. That is one click away from a copy of the screen asking for
   * a password, which is why the rule lives down here rather than in the one page
   * that builds an href out of a URL (`<gq-confirm>`, from `?next=`): a control that
   * cannot be made to point off-site is a bug nobody can reintroduce.
   *
   * So: an `http(s)` URL resolving to this origin, and nothing else. `external` — set
   * by hand, on the OAuth round-trips — is what lifts the origin test, since leaving
   * deliberately is the whole of what it means; the scheme test stands either way, so
   * `javascript:` is not a destination any control has. Anything refused falls
   * through to the `<button>` branch, exactly as an href-less control does.
   */
  private get linkHref(): string | null {
    // Empty is not a destination either: an `<a href="">` reloads the page it is on,
    // and a control given nothing has always drawn a button.
    if (!this.href) return null;
    // Resolved against the page it is drawn on, which is what the browser would do
    // with it — an href that cannot even be parsed is not a destination.
    let url: URL | null = null;
    try {
      url = new URL(this.href, location.href);
    } catch {
      url = null;
    }
    const httpish = url?.protocol === "https:" || url?.protocol === "http:";
    if (httpish && (this.external || url?.origin === location.origin)) return this.href;
    console.warn(`Refusing to link to ${this.href}: not a same-origin http(s) URL`);
    return null;
  }

  // ---- submitting the form it sits in ----
  //
  // Clicking is the easy half: `requestSubmit()` runs constraint validation and
  // fires `submit`, exactly as a native button would.
  //
  // The Enter key is the other half, and it can't be heard from here — the key is
  // pressed in the <input>, which has the focus, so the listener goes on the form.
  // The browser would do it itself if the form had a native submit button; a
  // form-associated custom element never counts as one (the spec picks the "default
  // button" among <button type=submit> / <input type=submit|image> only), so
  // without this a form with two fields would simply ignore Enter.

  formAssociatedCallback(form: HTMLFormElement | null): void {
    this.boundForm?.removeEventListener("keydown", this.onFormKeydown);
    this.boundForm = form;
    form?.addEventListener("keydown", this.onFormKeydown);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.boundForm?.removeEventListener("keydown", this.onFormKeydown);
    this.boundForm = null;
  }

  private onFormKeydown = (e: KeyboardEvent): void => {
    if (e.key !== "Enter" || e.isComposing || e.defaultPrevented) return;
    if (this.type !== "submit" || this.inactive) return;
    const form = this.internals.form;
    if (!form) return;
    // Only a single-line field submits on Enter: in a <textarea> the key writes a
    // newline, and a button or a link answers it themselves.
    const from = e.composedPath()[0];
    if (!(from instanceof HTMLInputElement) && !(from instanceof HTMLSelectElement)) return;
    // A native submit button in the form is already the default button, and several
    // submit controls would each fire: leave the job to the first one.
    if (form.querySelector("button[type='submit'],input[type='submit'],input[type='image']"))
      return;
    if (this.firstSubmitControl(form) !== this) return;
    // preventDefault first: on a one-field form the browser submits by itself when
    // there is no submit button, and that would make two submissions of one keypress.
    e.preventDefault();
    form.requestSubmit();
  };

  private firstSubmitControl(form: HTMLFormElement): GqControl | undefined {
    return [...form.elements].find(
      (el): el is GqControl => el instanceof GqControl && el.type === "submit",
    );
  }

  private onClick = (): void => {
    if (this.type === "submit" && !this.inactive) this.internals.form?.requestSubmit();
  };

  override willUpdate(): void {
    // The host wraps the real control; when that control carries a role of its
    // own, the wrapper has to leave the accessibility tree — a role="menu" owns
    // menuitems, not the boxes they sit in.
    if (this.controlRole) this.setAttribute("role", "none");
    else this.removeAttribute("role");
  }

  override render() {
    const cls = `control ${this.controlClass}`;
    const role = this.controlRole ?? undefined;
    const current = this.current ? "page" : undefined;
    // Written once for both branches, though only the button can be reached while
    // loading: a control that waits stops answering, and a control that does not
    // answer is a button, exactly as a disabled one is.
    const content = html`${this.loading
        ? html`<gq-spinner part="spinner"></gq-spinner>`
        : nothing}<slot></slot>`;
    // Asked for only when the control could be a link at all: an inactive one is a
    // button whatever its href says, and has nothing to refuse.
    const href = this.inactive ? null : this.linkHref;
    return href !== null
      ? html`<a
          class=${cls}
          part="control"
          href=${href}
          rel=${ifDefined(this.external ? "external" : undefined)}
          role=${ifDefined(role)}
          aria-current=${ifDefined(current)}
          >${content}</a
        >`
      : html`<button
          class=${cls}
          part="control"
          type="button"
          ?disabled=${this.inactive}
          aria-busy=${ifDefined(this.loading ? "true" : undefined)}
          role=${ifDefined(role)}
          aria-current=${ifDefined(current)}
          @click=${this.onClick}
        >
          ${content}
        </button>`;
  }
}
