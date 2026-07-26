// Tiny DOM helper shared across the components. Nothing here looks an element up
// in the document: a component talks to its own tree, and upward.

/**
 * Announce something upward from a component. `composed` is what makes it cross
 * the shadow boundaries between a component and whoever owns it — without it the
 * event would stop at the root it was fired in.
 */
export function emit(el: EventTarget, name: string, detail?: unknown): void {
  el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}
