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
  /* Said, not shown: text a screen reads out that the eye has no need of — an icon
     it can't see, the nature of a message the colour already carries. Out of sight
     without leaving the accessibility tree, which display:none would do. */
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;
