// The form fields, shared by every screen that draws one.
//
// They stay *native* elements styled from here, and that is a platform
// constraint, not a preference: an <input> slotted into a component leaves the
// <form> as far as the DOM is concerned, so `form.elements.namedItem(...)` —
// which every form in this app reads — returns null. Keeping the fields in the
// same shadow root as their form keeps that working for free.
//
// The buttons around them are components: <gq-button> and <gq-link>, which are
// form-associated and submit through `type="submit"` (see components/control.ts).
import { css } from "lit";

export const fields = css`
  /* The usual form shape: fields stacked, one action at the bottom. */
  form.stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 12px;
  }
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
  select.field {
    padding: 8px 10px;
  }
  /* Inline in a row (renaming a profile) rather than in a form of its own. */
  .field.compact {
    border-radius: 8px;
    padding: 8px 10px;
  }
`;
