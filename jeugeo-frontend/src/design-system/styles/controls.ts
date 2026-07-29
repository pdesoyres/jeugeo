// The form fields, shared by every screen that draws one.
//
// Text fields are <gq-input>, which draws this same look on the native <input> it
// owns; what stays here is the shape of the form around them, and the plain
// <select>, which no component wraps yet.
//
// The buttons are components too: <gq-button> and <gq-link>, form-associated and
// submitting through `type="submit"` (see components/control.ts).
//
// The `--gq-field-*` block is level 3 of the token system, and it is declared on
// `:host` from inside a shared fragment on purpose: whichever component includes
// `fieldLook` — <gq-input>, <gq-combobox>, or a page drawing a plain <select> —
// gets the same handful of overridable names on its own host.
import { css } from "lit";

/** The look of a field, shared by <gq-input> and the plain selects. */
export const fieldLook = css`
  :host {
    --gq-field-bg: var(--gq-color-surface-sunken);
    --gq-field-color: var(--gq-color-text);
    --gq-field-border-color: var(--gq-color-border);
    --gq-field-border-color-focus: var(--gq-color-accent);
    --gq-field-border-color-invalid: var(--gq-color-danger);
    --gq-field-border-width: var(--gq-border-width);
    --gq-field-radius: var(--gq-radius-2xl);
    --gq-field-padding: var(--gq-pad-field);
    --gq-field-radius-compact: var(--gq-radius-xl);
    --gq-field-padding-compact: var(--gq-space-sm) var(--gq-space-md);
  }
  .field {
    font: inherit;
    background: var(--gq-field-bg);
    border: var(--gq-field-border-width) solid var(--gq-field-border-color);
    border-radius: var(--gq-field-radius);
    color: var(--gq-field-color);
    padding: var(--gq-field-padding);
  }
  .field:focus {
    outline: none;
    border-color: var(--gq-field-border-color-focus);
  }
  /* Inline in a row (renaming a profile) rather than in a form of its own. */
  .field.compact {
    border-radius: var(--gq-field-radius-compact);
    padding: var(--gq-field-padding-compact);
  }
`;

export const fields = css`
  /* The usual form shape: fields stacked, one action at the bottom. */
  form.stack {
    display: flex;
    flex-direction: column;
    gap: var(--gq-space-md);
    margin-bottom: var(--gq-space-lg);
  }
  ${fieldLook}
  select.field {
    padding: var(--gq-field-padding-compact);
  }
`;
