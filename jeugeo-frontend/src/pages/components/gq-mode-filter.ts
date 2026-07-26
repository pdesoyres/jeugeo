// "Mode : …" — the dropdown that narrows a screen to one continent or game mode.
// Stats and the leaderboard both show it, and both deep-link the choice into
// their own URL, so it reports the key and lets the page decide where that goes.
import { css, html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { base } from "../../design-system/styles/base.ts";
import { fields } from "../../design-system/styles/controls.ts";
import { CONTINENTS } from "../../game/data/continents.ts";
import { continentLabel, MODES } from "../../game/data/modes.ts";

@customElement("gq-mode-filter")
export class GqModeFilter extends LitElement {
  /** The selected key, or "all". */
  @property() mode = "all";

  static override styles = [
    base,
    fields,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 14px;
      }
      label {
        color: var(--muted);
        font-size: 13px;
      }
    `,
  ];

  private onChange(e: Event): void {
    this.dispatchEvent(
      new CustomEvent<string>("select", {
        detail: (e.target as HTMLSelectElement).value,
        bubbles: true,
        composed: true,
      }),
    );
  }

  override render() {
    const keys = [...CONTINENTS.map((c) => c.key), ...Object.keys(MODES)];
    return html`
      <label for="mode">Mode :</label>
      <select class="field" id="mode" @change=${(e: Event) => this.onChange(e)}>
        <option value="all" ?selected=${this.mode === "all"}>Tous les modes</option>
        ${keys.map(
          (k) =>
            html`<option value=${k} ?selected=${k === this.mode}>${continentLabel(k)}</option>`,
        )}
      </select>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-mode-filter": GqModeFilter;
  }
}
