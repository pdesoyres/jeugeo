// Start menu: pick a continent or a France / US mode. Each choice deep-links to
// /play/:mode via the router.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { CONTINENTS, isSovereign } from "../game/data/continents.ts";
import { ctx } from "../game/core/context.ts";
import { MODES } from "../game/data/modes.ts";
import { paths, navigate } from "../game/core/router.ts";
import { getOptions } from "../game/core/session.ts";
import { GqScreen } from "../game/components/gq-screen.ts";
import "./components/gq-card.ts"; // the layout this screen sits in

@customElement("gq-menu")
export class GqMenu extends GqScreen {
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
    const play = (key: string) => () => navigate(paths.play(key));
    return html`
      <gq-card wide>
        <h2>Choisissez un mode</h2>
        <p>
          Une zone vous est demandée : cliquez dessus. ${getOptions().attempts} essais par zone.<br />
          Plus vous êtes rapide et précis, plus vous marquez de points.
        </p>
        <div class="mode-group">Continents — cliquez sur le pays</div>
        <div class="continents">
          ${CONTINENTS.map(
            (c) => html`
              <button class="cont" @click=${play(c.key)}>
                ${c.label}<small>${counts[c.key]} pays</small>
              </button>
            `,
          )}
        </div>
        <div class="mode-group">Frontières — cliquez sur la zone</div>
        <div class="continents">
          <button class="cont" @click=${play("fr-regions")}>
            Régions de France<small>${MODES["fr-regions"]!.count} régions</small>
          </button>
          <button class="cont" @click=${play("fr-departements")}>
            Départements de France<small>${MODES["fr-departements"]!.count} départements</small>
          </button>
          <button class="cont" @click=${play("us-etats")}>
            États des États-Unis<small>${MODES["us-etats"]!.count} états</small>
          </button>
        </div>
        <div class="mode-group">France — Villes (placez la ville)</div>
        <div class="continents">
          <button class="cont" @click=${play("fr-villes-junior")}>
            Villes — Junior<small>${MODES["fr-villes-junior"]!.count} villes faciles</small>
          </button>
          <button class="cont" @click=${play("fr-villes")}>
            Villes — Confirmé<small>${MODES["fr-villes"]!.count} villes</small>
          </button>
        </div>
        <div class="mode-group">Mers & océans — cliquez sur l'étendue d'eau</div>
        <div class="continents">
          <button class="cont" @click=${play("mers-junior")}>
            Mers & océans — Junior
            <small>${MODES["mers-junior"]!.count} mers et océans à connaître</small>
          </button>
          <button class="cont" @click=${play("mers")}>
            Mers & océans — Confirmé
            <small>${MODES["mers"]!.count} mers, océans et golfes</small>
          </button>
        </div>
        <div class="mode-group">Fleuves & rivières — cliquez sur le cours d'eau</div>
        <div class="continents">
          <button class="cont" @click=${play("riv-fr-junior")}>
            France — Junior<small>${MODES["riv-fr-junior"]!.count} fleuves à connaître</small>
          </button>
          <button class="cont" @click=${play("riv-fr")}>
            France — Confirmé<small>${MODES["riv-fr"]!.count} fleuves et rivières</small>
          </button>
          ${CONTINENTS.map(
            (c) => html`
              <button class="cont" @click=${play("riv-" + c.key)}>
                ${c.label}<small>${MODES["riv-" + c.key]!.count} cours d'eau</small>
              </button>
            `,
          )}
        </div>
        <div class="mode-group">Capitales — cliquez sur le pays</div>
        <div class="continents">
          ${CONTINENTS.map(
            (c) => html`
              <button class="cont" @click=${play("cap-" + c.key)}>
                ${c.label}<small>${MODES["cap-" + c.key]!.count} capitales</small>
              </button>
            `,
          )}
        </div>
        <div class="mode-group">Drapeaux — cliquez sur le pays</div>
        <div class="continents">
          ${CONTINENTS.map(
            (c) => html`
              <button class="cont" @click=${play("flag-" + c.key)}>
                ${c.label}<small>${MODES["flag-" + c.key]!.count} drapeaux</small>
              </button>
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
