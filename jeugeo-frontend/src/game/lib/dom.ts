// Tiny DOM helpers shared across the game modules.

/** querySelector shorthand, typed to the element you expect. */
export function $<E extends Element = HTMLElement>(sel: string): E {
  return document.querySelector<E>(sel) as E;
}
