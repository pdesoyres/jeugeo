// Base class for the overlay screen components. They render in light DOM (no
// shadow root) so the shared overlay styles (game/styles/overlays.css) apply and
// the markup stays identical to the original screens.
import { LitElement } from "lit";

export abstract class GqScreen extends LitElement {
  protected override createRenderRoot(): HTMLElement {
    return this;
  }
}
