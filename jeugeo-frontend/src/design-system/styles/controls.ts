// The form fields, shared by every screen that draws one.
//
// Text fields are <gq-input>, which draws this same look on the native <input> it
// owns; what stays here is the shape of the form around them, and the plain
// <select>, which no component wraps yet.
//
// The buttons are components too: <gq-button> and <gq-link>, form-associated and
// submitting through `type="submit"` (see components/control.ts).
import { css } from "lit";

/** The look of a field, shared by <gq-input> and the plain selects. */
export const fieldLook = css`
  .field {
    font: inherit;
    background: var(--field);
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--text);
    padding: 12px 13px;
  }
  .field:focus {
    outline: none;
    border-color: var(--accent);
  }
  /* Inline in a row (renaming a profile) rather than in a form of its own. */
  .field.compact {
    border-radius: 8px;
    padding: 8px 10px;
  }
`;

export const fields = css`
  /* The usual form shape: fields stacked, one action at the bottom. */
  form.stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 12px;
  }
  ${fieldLook}
  select.field {
    padding: 8px 10px;
  }
`;
