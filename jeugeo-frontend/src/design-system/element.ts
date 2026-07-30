// The base class every component in this app extends, and the only thing it
// does is make forgetting `base` impossible.
//
// A shadow root inherits the design tokens (custom properties cross the
// boundary) and nothing else — so `box-sizing: border-box`, the focus ring and
// `.sr-only` have to be restated inside every one of them. That was a
// convention: `static styles = [base, css`…`]`, written by hand, thirty-five
// times.
//
// A convention written thirty-five times is a convention that is wrong
// somewhere, and it was wrong in eight places at once. The failures are quiet
// and none of them looks like a missing stylesheet: `<gq-hud>` drew the words
// " (profil actif)" in the middle of its profile menu, because the `.sr-only`
// span meant for a screen reader had no rule to hide it; an `<svg>` sized in a
// box that is not `border-box` grows past the line it sits in, which is how
// three separate reviews ended up with a 150px star in the header. Nothing in a
// diff, nothing in the console, nothing that says "stylesheet" when you go
// looking.
//
// So the guarantee moves into the class. `finalizeStyles` is Lit's hook for
// deciding what a component's styles finally *are* — called once, when the class
// is first finalized, with whatever the subclass declared. Prepending `base`
// there means no subclass can leave it out, whatever it writes in its own
// `static styles`. Lit de-duplicates the list, so including it again by hand
// would cost nothing; there is simply no longer any reason to.
//
// The rule is therefore: **extend `GqElement`, never `LitElement` directly, and
// never mention `base` again.**
import { LitElement, type CSSResultGroup, type CSSResultOrNative } from "lit";
import { base } from "./styles/base.ts";

export class GqElement extends LitElement {
  protected static override finalizeStyles(styles?: CSSResultGroup): Array<CSSResultOrNative> {
    return super.finalizeStyles([base, styles ?? []]);
  }
}
