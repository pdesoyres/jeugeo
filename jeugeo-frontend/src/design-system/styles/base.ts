// What every shadow root has to restate for itself. The global reset
// (styles/reset.css) stops at the shadow boundary — `box-sizing` and the
// focus ring do not inherit — so each component includes this first in its
// `static styles`. The design tokens do cross the boundary (custom properties
// inherit), which is why levels 1 and 2 stay plain global stylesheets and the
// ring below can be drawn from the very same `--gq-focus-ring-*` the reset uses.
import { css } from "lit";

export const base = css`
  * {
    box-sizing: border-box;
  }
  :focus-visible {
    outline: var(--gq-focus-ring-width) solid var(--gq-focus-ring-color);
    outline-offset: var(--gq-focus-ring-offset);
    border-radius: var(--gq-focus-ring-radius);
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
