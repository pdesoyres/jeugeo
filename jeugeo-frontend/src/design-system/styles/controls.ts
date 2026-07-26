// Buttons and form fields, shared by every screen that draws one.
//
// These stay *native* elements styled from here rather than becoming components,
// and that is a platform constraint, not a preference: an <input> slotted into a
// component leaves the <form> as far as the DOM is concerned, so
// `form.elements.namedItem(...)` — which every form in this app reads — returns
// null; and a <button type="submit"> locked inside a shadow root neither submits
// the outer form nor gives it the submit button implicit submission (the Enter
// key) needs. Keeping the form, its fields and its submit button in the same
// shadow root keeps all of that working for free.
import { css } from "lit";

export const buttons = css`
  /* The two raised buttons: the screen's main action, and the mode tiles. */
  button.primary,
  button.tile {
    font: inherit;
    cursor: pointer;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--panel-2);
    color: var(--text);
    padding: 12px 14px;
    font-weight: 600;
    transition:
      transform 0.1s,
      background 0.15s,
      border-color 0.15s;
  }
  button.primary:hover,
  button.tile:hover {
    background: var(--line);
    border-color: var(--accent);
    transform: translateY(-1px);
  }
  button.tile small {
    display: block;
    color: var(--muted);
    font-weight: 400;
    font-size: 11px;
    margin-top: 2px;
  }
  button.primary {
    background: var(--accent);
    color: var(--on-accent);
    border: none;
    width: 100%;
    margin-top: 6px;
    font-size: 16px;
    padding: 14px;
  }

  /* "Continuer avec Google / GitHub" — quieter than primary, wider than a link. */
  button.provider {
    font: inherit;
    cursor: pointer;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--panel-2);
    color: var(--text);
    padding: 12px 14px;
    font-weight: 600;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  button.provider:hover {
    background: var(--line);
    border-color: var(--accent);
  }

  /* A button that reads as a link: secondary actions, inline in a row. */
  button.link {
    font: inherit;
    background: none;
    border: none;
    color: var(--muted);
    cursor: pointer;
    font-size: 13px;
    padding: 4px;
  }
  button.link:hover {
    color: var(--accent);
  }
  button.link:disabled {
    opacity: 0.45;
    cursor: default;
  }
  /* After :hover on purpose — a destructive action keeps its colour throughout. */
  button.link.danger,
  button.link.danger:hover {
    color: var(--bad);
  }

  /* An irreversible action that deserves to look like one, rather than hiding
     behind a text link (deleting the account). */
  button.destructive {
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    padding: 11px 16px;
    border-radius: 10px;
    border: 1px solid var(--bad);
    background: transparent;
    color: var(--bad);
    transition: background 0.15s;
  }
  button.destructive:hover {
    background: color-mix(in srgb, var(--bad) 18%, transparent);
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
