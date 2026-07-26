// Start menu: pick a continent or a France / US mode. Every tile is a link to
// /play/:mode — a mode is a page, sharable and openable in a new tab.
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { CONTINENTS, isSovereign } from "../game/data/continents.ts";
import { ctx } from "../game/core/context.ts";
import { MODES } from "../game/data/modes.ts";
import { paths } from "../game/core/router.ts";
import { getOptions } from "../game/core/session.ts";
import { cardText } from "./components/gq-card.ts";
import "../design-system/components/gq-button.ts";

@customElement("gq-menu")
export class GqMenu extends LitElement {
  static override styles = [
    base,
    cardText,
    css`
      /* A labelled rule between two groups of modes. */
      .group {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 14px 0 8px;
        color: var(--muted);
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      .group:first-of-type {
        margin-top: 8px;
      }
      .group::before,
      .group::after {
        content: "";
        flex: 1;
        height: 1px;
        background: var(--line);
      }
      /* Fit as many ~150px columns as the width allows, wrapping down on narrow
         cards. */
      .modes {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px;
        margin-bottom: 8px;
      }
    `,
  ];

  private counts(): Record<string, number> {
    const feats = ctx.allFeatures ?? [];
    const counts: Record<string, number> = {};
    for (const c of CONTINENTS)
      counts[c.key] = feats.filter(
        (f) => f.properties.CONTINENT === c.key && isSovereign(f),
      ).length;
    return counts;
  }

  override render() {
    const counts = this.counts();
    const play = (key: string): string => paths.play(key);
    return html`
      <gq-card wide>
        <h2>Choisissez un mode</h2>
        <p>
          Une zone vous est demandée : cliquez dessus. ${getOptions().attempts} essais par zone.<br />
          Plus vous êtes rapide et précis, plus vous marquez de points.
        </p>
        <div class="group">Continents — cliquez sur le pays</div>
        <div class="modes">
          ${CONTINENTS.map(
            (c) => html`
              <gq-button variant="tile" href=${play(c.key)}>
                ${c.label}<small>${counts[c.key]} pays</small>
              </gq-button>
            `,
          )}
        </div>
        <div class="group">Frontières — cliquez sur la zone</div>
        <div class="modes">
          <gq-button variant="tile" href=${play("fr-regions")}>
            Régions de France<small>${MODES["fr-regions"]!.count} régions</small>
          </gq-button>
          <gq-button variant="tile" href=${play("fr-departements")}>
            Départements de France<small>${MODES["fr-departements"]!.count} départements</small>
          </gq-button>
          <gq-button variant="tile" href=${play("us-etats")}>
            États des États-Unis<small>${MODES["us-etats"]!.count} états</small>
          </gq-button>
        </div>
        <div class="group">France — Villes (placez la ville)</div>
        <div class="modes">
          <gq-button variant="tile" href=${play("fr-villes-junior")}>
            Villes — Junior<small>${MODES["fr-villes-junior"]!.count} villes faciles</small>
          </gq-button>
          <gq-button variant="tile" href=${play("fr-villes")}>
            Villes — Confirmé<small>${MODES["fr-villes"]!.count} villes</small>
          </gq-button>
        </div>
        <div class="group">Mers & océans — cliquez sur l'étendue d'eau</div>
        <div class="modes">
          <gq-button variant="tile" href=${play("mers-junior")}>
            Mers & océans — Junior
            <small>${MODES["mers-junior"]!.count} mers et océans à connaître</small>
          </gq-button>
          <gq-button variant="tile" href=${play("mers")}>
            Mers & océans — Confirmé
            <small>${MODES["mers"]!.count} mers, océans et golfes</small>
          </gq-button>
        </div>
        <div class="group">Fleuves & rivières — cliquez sur le cours d'eau</div>
        <div class="modes">
          <gq-button variant="tile" href=${play("riv-fr-junior")}>
            France — Junior<small>${MODES["riv-fr-junior"]!.count} fleuves à connaître</small>
          </gq-button>
          <gq-button variant="tile" href=${play("riv-fr")}>
            France — Confirmé<small>${MODES["riv-fr"]!.count} fleuves et rivières</small>
          </gq-button>
          ${CONTINENTS.map(
            (c) => html`
              <gq-button variant="tile" href=${play("riv-" + c.key)}>
                ${c.label}<small>${MODES["riv-" + c.key]!.count} cours d'eau</small>
              </gq-button>
            `,
          )}
        </div>
        <div class="group">Capitales — cliquez sur le pays</div>
        <div class="modes">
          ${CONTINENTS.map(
            (c) => html`
              <gq-button variant="tile" href=${play("cap-" + c.key)}>
                ${c.label}<small>${MODES["cap-" + c.key]!.count} capitales</small>
              </gq-button>
            `,
          )}
        </div>
        <div class="group">Drapeaux — cliquez sur le pays</div>
        <div class="modes">
          ${CONTINENTS.map(
            (c) => html`
              <gq-button variant="tile" href=${play("flag-" + c.key)}>
                ${c.label}<small>${MODES["flag-" + c.key]!.count} drapeaux</small>
              </gq-button>
            `,
          )}
        </div>
      </gq-card>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-menu": GqMenu;
  }
}
