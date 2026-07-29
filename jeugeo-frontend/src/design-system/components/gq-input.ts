// A text field that knows how to say what is wrong with it: the label above, the
// <input> itself, and the failure message right underneath, where the eye already
// is. A form-level message ("your session expired") stays a <gq-message> in the
// form; anything general is a toast (see gq-toast.ts).
//
// It is form-associated, and that is the whole point of it being a component at
// all. A native <input> *slotted* into a component leaves its <form> as far as the
// DOM is concerned, so `form.elements.namedItem("email")` — which every form here
// reads — would answer null. A form-associated custom element that keeps its input
// inside its own shadow root is the way back in: it appears in `form.elements`
// under its `name`, and `.value` reads what was typed.
//
//   const email = fieldValue(form, "email").trim();   // see the bottom of this file
//
// `delegatesFocus` makes the host stand in for the input it wraps: focus(), a
// click on the label, and the `autofocus` attribute all land on the field.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { base } from "../styles/base.ts";
import { fieldLook } from "../styles/controls.ts";
import "./gq-message.ts";

@customElement("gq-input")
export class GqInput extends LitElement {
  static formAssociated = true;
  static override shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  /** Its name in the form — reflected, since that is what `form.elements` indexes. */
  @property({ reflect: true }) name = "";
  @property() type = "text";
  @property() value = "";
  @property() placeholder = "";
  @property() autocomplete = "";
  @property({ attribute: "maxlength", type: Number }) maxLength: number | undefined;
  /**
   * What the field is, shown above it. Every field carries one: a placeholder is
   * not a label — it leaves as soon as one types, and takes the question with it.
   */
  @property() label = "";
  /** What is wrong with what was typed. Cleared as soon as it is typed over. */
  @property() error: string | null = null;
  /** The shorter look, for a field sharing a line inside a row. */
  @property({ type: Boolean }) compact = false;

  @query("input") private input!: HTMLInputElement;
  private internals = this.attachInternals();

  static override styles = [
    base,
    fieldLook,
    css`
      :host {
        /* Level 3 — the label above the field; the field itself is dressed by
           the --gq-field-* block fieldLook puts on this same host. */
        --gq-input-gap: var(--gq-space-2xs);
        --gq-input-label-font-size: var(--gq-font-size-body);
        --gq-input-label-font-weight: var(--gq-font-weight-semibold);

        display: flex;
        flex-direction: column;
        gap: var(--gq-input-gap);
        /* In a row (.new-profile, a rename) the field is what takes the space. */
        min-width: 0;
        /* The label and the message belong to the field, so they line up with what
           is typed in it — including on the screens that centre all they hold. */
        text-align: left;
      }
      label {
        font-size: var(--gq-input-label-font-size);
        font-weight: var(--gq-input-label-font-weight);
      }
      .field {
        width: 100%;
      }
      .field[aria-invalid="true"] {
        border-color: var(--gq-field-border-color-invalid);
      }
    `,
  ];

  /** What the field held before anyone typed — where a form reset takes it back to. */
  private defaultValue = "";

  override willUpdate(): void {
    // What the form submits.
    this.internals.setFormValue(this.value);
  }

  override firstUpdated(): void {
    this.defaultValue = this.value;
    // `autofocus` only does something for an element parsed with the document; ours
    // are rendered long after, so the attribute is honoured here by hand.
    if (this.hasAttribute("autofocus")) this.focus();
  }

  /** Put the caret in the field. `delegatesFocus` covers the host, this the calls. */
  override focus(options?: FocusOptions): void {
    this.input?.focus(options);
  }

  formResetCallback(): void {
    this.value = this.defaultValue;
    this.error = null;
  }

  private onInput(e: Event): void {
    this.value = (e.target as HTMLInputElement).value;
    // The message described what was there a moment ago. The screen owns the error
    // and will hand it back on its next render if it still stands.
    this.error = null;
  }

  override render() {
    const id = "field";
    return html`
      ${this.label ? html`<label part="label" for=${id}>${this.label}</label>` : nothing}
      <input
        id=${id}
        class="field ${this.compact ? "compact" : ""}"
        part="input"
        type=${this.type}
        .value=${this.value}
        placeholder=${this.placeholder}
        autocomplete=${ifDefined(this.autocomplete || undefined)}
        maxlength=${ifDefined(this.maxLength)}
        aria-invalid=${this.error ? "true" : "false"}
        aria-describedby=${ifDefined(this.error ? "error" : undefined)}
        @input=${this.onInput}
      />
      ${this.error ? html`<gq-message id="error" kind="error">${this.error}</gq-message>` : nothing}
    `;
  }
}

/** What was typed in the named field of a form — "" when there is no such field. */
export function fieldValue(form: HTMLFormElement, name: string): string {
  const el = form.elements.namedItem(name);
  return el instanceof GqInput ? el.value : "";
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-input": GqInput;
  }
}
