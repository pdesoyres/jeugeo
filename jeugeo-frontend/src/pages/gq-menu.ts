// Start menu: one card per group of modes (pays, capitales, fleuves…), each
// holding its modes as tiles. Every tile is a link to /play/<groupe>/<mode> — a
// mode is a page, sharable and openable in a new tab — and every card's heading
// is a link to /play/<groupe>, the same menu narrowed to that one card. Which is
// what `group` below holds: set, this page draws that card alone.
//
// Nothing here knows the modes individually: the catalogue (game/data/modes.ts)
// says what the groups are, what is in them and how each one is named, and this
// page only lays that out.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { MODE_GROUPS, modeGroup, modesInGroup, modeTally, MODES } from "../game/data/modes.ts";
import type { ModeGroup } from "../game/core/types.ts";
import { paths } from "../core/router.ts";
import { getOptions } from "../core/session.ts";
import "../design-system/components/gq-button.ts";
import "../design-system/components/gq-link.ts";
import "./components/gq-page.ts";

@customElement("gq-menu")
export class GqMenu extends LitElement {
  /** A group key to show alone, from /play/:group. Empty = the whole menu. */
  @property() group = "";

  static override styles = [
    base,
    css`
      /* One card per row, in the order MODE_GROUPS lists them: the groups are a
         sequence, and a sequence is read down a column. It is the modes *inside* a
         card that spread sideways (see .modes) — stacking those too would turn the
         menu into a ribbon of 33 tiles. */
      .groups {
        display: grid;
        gap: 14px;
      }
      .grp {
        margin: 0;
        padding: 16px 18px 18px;
        background: var(--panel-2);
        border: 1px solid var(--line);
        border-radius: 14px;
      }
      .grp h3 {
        display: flex;
        align-items: baseline;
        gap: 8px;
        font-family: var(--serif);
        font-size: 19px;
        font-weight: 600;
        margin: 0;
      }
      .grp .ico {
        font-size: 17px;
      }
      /* The heading is the way into the group's own page; it still has to read as
         a heading, so it takes the look rather than <gq-link>'s. */
      .grp h3 gq-link::part(control) {
        font: inherit;
        color: var(--text);
        padding: 0;
      }
      .grp h3 gq-link:hover::part(control) {
        color: var(--accent);
      }
      .hint {
        color: var(--muted);
        font-size: 12px;
        margin: 4px 0 12px;
      }
      /* Fit as many ~9.5rem columns as the card allows, wrapping down on a narrow
         one. Within a card the modes are siblings, not a sequence, so filling the
         width costs nothing. */
      .modes {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
        gap: 8px;
      }
      /* Back out of a single group, above its card. */
      .back {
        margin-bottom: 12px;
      }
    `,
  ];

  /**
   * One group's card, its heading the way into the group's own page. On that page
   * the card drops the heading: the page above it already carries the name and the
   * instruction, and saying either twice on one screen says nothing.
   */
  private card(group: ModeGroup, alone: boolean) {
    return html`
      <section class="grp">
        ${alone
          ? nothing
          : html`
              <h3>
                <span class="ico" aria-hidden="true">${group.icon}</span>
                <gq-link href=${paths.play(group.key)}>${group.label}</gq-link>
              </h3>
              <p class="hint">${group.hint}</p>
            `}
        <div class="modes">
          ${modesInGroup(group.key).map(
            (key) => html`
              <gq-button variant="tile" href=${paths.play(key)}>
                ${MODES[key]!.label}<small>${modeTally(key)}</small>
              </gq-button>
            `,
          )}
        </div>
      </section>
    `;
  }

  override render() {
    // An unknown group in the URL is not an error worth a screen: show the lot.
    const only = this.group ? modeGroup(this.group) : undefined;
    const groups = only ? [only] : MODE_GROUPS;
    return html`
      <gq-page
        heading=${only ? `${only.icon} ${only.label}` : "Choisissez un mode"}
        .sub=${only
          ? only.hint
          : html`Une zone vous est demandée : cliquez dessus. ${getOptions().attempts} essais par
              zone.<br />Plus vous êtes rapide et précis, plus vous marquez de points.`}
      >
        ${only
          ? html`<div class="back"><gq-link href=${paths.menu}>← Tous les modes</gq-link></div>`
          : nothing}
        <div class="groups">${groups.map((g) => this.card(g, Boolean(only)))}</div>
      </gq-page>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-menu": GqMenu;
  }
}
