// Shared shadow-DOM styles for the question cartouche: the map-cartouche card
// (double rule + drop shadow) used by both the live prompt (<gq-prompt>) and the
// end-of-game recap (<gq-recap>). Each sits at the same spot on the game
// surface; the page renders whichever of the two is the current card.
//
// Level 3 of the token system, declared on the host of whichever of the two
// includes the fragment — and `--gq-cartouche-frame` is the whole reason it is
// worth naming: the pulse in gq-prompt.ts has to restate that shadow to animate
// it, so the resting frame has to exist under one name or the two drift apart.
import { css } from "lit";

export const cartouche = css`
  * {
    box-sizing: border-box;
  }
  :host {
    --gq-cartouche-inset: var(--gq-space-2xl);
    --gq-cartouche-min-width: 260px;
    --gq-cartouche-max-width: 340px;
    --gq-cartouche-padding: var(--gq-space-xl) var(--gq-space-5xl);
    --gq-cartouche-bg: linear-gradient(
      var(--gq-color-surface-cartouche-top),
      var(--gq-color-surface-cartouche-bottom)
    );
    /* The card is paper, so the ink on it is the ink of a sheet and not the
       cream the table's text is set in: without this, a <gq-prompt> sitting in
       the game surface inherits the shell's colour and the country's name comes
       out cream on cream. */
    --gq-cartouche-color: var(--gq-color-on-surface-cartouche);
    --gq-cartouche-blur: var(--gq-blur-none);
    --gq-cartouche-border-color: var(--gq-color-border);
    --gq-cartouche-radius: var(--gq-radius-2xl);
    /* The double edge, as two rings at zero blur. The outer one is the inner one
       plus a hairline, so widening the rule keeps both concentric. */
    --gq-cartouche-rule: var(--gq-border-width-rule);
    --gq-cartouche-rule-outer: calc(var(--gq-cartouche-rule) + var(--gq-border-width));
    --gq-cartouche-rule-color: var(--gq-color-surface-raised);
    --gq-cartouche-rule-color-outer: var(--gq-color-accent);
    --gq-cartouche-frame:
      0 0 0 var(--gq-cartouche-rule) var(--gq-cartouche-rule-color),
      0 0 0 var(--gq-cartouche-rule-outer) var(--gq-cartouche-rule-color-outer), var(--gq-shadow-md);

    position: absolute;
    top: var(--gq-cartouche-inset);
    left: var(--gq-cartouche-inset);
    display: block;
    box-sizing: border-box;
    min-width: var(--gq-cartouche-min-width);
    max-width: var(--gq-cartouche-max-width);
    padding: var(--gq-cartouche-padding);
    color: var(--gq-cartouche-color);
    text-align: center;
    background: var(--gq-cartouche-bg);
    backdrop-filter: blur(var(--gq-cartouche-blur));
    border: var(--gq-border-width) solid var(--gq-cartouche-border-color);
    border-radius: var(--gq-cartouche-radius);
    box-shadow: var(--gq-cartouche-frame);
  }
`;
