// What every shadow root has to restate for itself. The global reset
// (styles/reset.css) stops at the shadow boundary — `box-sizing` and the
// focus ring do not inherit — so each component includes this first in its
// `static styles`. The design tokens do cross the boundary (custom properties
// inherit), which is why they stay a plain global stylesheet.
import { css } from "lit";

export const base = css`
  * {
    box-sizing: border-box;
  }
  :focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 3px;
  }
`;
