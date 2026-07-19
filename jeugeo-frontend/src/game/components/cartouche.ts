// Shared shadow-DOM styles for the question cartouche: the map-cartouche card
// (double rule + drop shadow) used by both the live prompt (<gq-prompt>) and the
// end-of-game recap (<gq-recap>). Each sits at the same spot in <main>; only one
// is shown at a time (toggled via the `hidden` attribute).
import { css } from "lit";

export const cartouche = css`
  * {
    box-sizing: border-box;
  }
  :host {
    position: absolute;
    top: 16px;
    left: 16px;
    display: block;
    box-sizing: border-box;
    min-width: 260px;
    max-width: 340px;
    padding: 14px 24px;
    text-align: center;
    background: linear-gradient(rgba(16, 52, 61, 0.95), rgba(10, 33, 41, 0.95));
    backdrop-filter: blur(6px);
    border: 1px solid var(--accent);
    border-radius: 5px;
    box-shadow:
      0 0 0 3px var(--sea-deep),
      0 0 0 4px rgba(227, 162, 59, 0.45),
      0 14px 34px rgba(0, 0, 0, 0.45);
  }
  :host([hidden]) {
    display: none;
  }
`;
