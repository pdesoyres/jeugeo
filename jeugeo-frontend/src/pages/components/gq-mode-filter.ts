// "Mode : …" — the field that narrows a screen to one group of modes, or to one
// mode. Stats and the leaderboard both show it, and both deep-link the choice
// into their own URL, so what it reports is the key and the page decides where
// that goes.
//
// It holds nothing and draws nothing of its own: it turns the mode catalogue into
// the lines of a <gq-combobox> — a section per group, the group itself choosable
// as the whole of it — and lets the combobox's `select` event carry on up to the
// page unchanged.
import { css, html } from "lit";
import { GqElement } from "../../design-system/element.ts";
import { customElement, property } from "lit/decorators.js";
import { MODE_GROUPS, modeLabel, modesInGroup, MODES } from "../../game/data/modes.ts";
import type { ComboItem } from "../../design-system/components/gq-combobox.ts";
import "../../design-system/components/gq-combobox.ts";

@customElement("gq-mode-filter")
export class GqModeFilter extends GqElement {
  /** The selected key: "all", a group key, or a mode key. */
  @property() mode = "all";

  static override styles = css`
    :host {
      /* Level 3 — all this component adds to the combobox it draws. */
      --gq-mode-filter-max-width: 24rem;
      --gq-mode-filter-margin-bottom: var(--gq-space-2xl);

      display: block;
      /* A field, not a banner: it keeps to a field's width. */
      max-width: var(--gq-mode-filter-max-width);
      margin-bottom: var(--gq-mode-filter-margin-bottom);
    }
  `;

  /** Every choosable key, in the order the menu presents them. */
  private items(): ComboItem[] {
    const items: ComboItem[] = [{ value: "all", label: modeLabel("all") }];
    for (const group of MODE_GROUPS) {
      items.push({ value: group.key, label: group.label, section: true });
      for (const key of modesInGroup(group.key))
        items.push({ value: key, label: MODES[key]!.label, path: modeLabel(key) });
    }
    return items;
  }

  override render() {
    return html`
      <gq-combobox label="Mode" .items=${this.items()} value=${this.mode}></gq-combobox>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-mode-filter": GqModeFilter;
  }
}
