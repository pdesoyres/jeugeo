// Game options: attempts per zone, and whether played zones stay locked. Saved
// to the current user's account via the API.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { navigate, paths } from "../router.ts";
import { getOptions, setOptions } from "../session.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-options")
export class GqOptions extends GqScreen {
  private async setAttempts(n: number): Promise<void> {
    await setOptions(n, getOptions().lockSolved);
    this.requestUpdate();
  }

  private async setLock(checked: boolean): Promise<void> {
    await setOptions(getOptions().attempts, checked);
    this.requestUpdate();
  }

  override render() {
    const o = getOptions();
    return html`
      <div class="card wide">
        <div class="card-head">
          <h2>Options</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
        <div class="opt-row">
          <div class="opt-label">
            <b>Nombre d'essais</b><small>Tentatives autorisées par pays</small>
          </div>
          <div class="segmented">
            ${[1, 2, 3, 4, 5].map(
              (n) =>
                html`<button
                  class=${n === o.attempts ? "sel" : ""}
                  @click=${() => void this.setAttempts(n)}
                >
                  ${n}
                </button>`,
            )}
          </div>
        </div>
        <div class="opt-row">
          <div class="opt-label">
            <b>Verrouiller les pays joués</b>
            <small>Les pays trouvés ou ratés restent marqués et non cliquables ensuite</small>
          </div>
          <label class="switch">
            <input
              type="checkbox"
              ?checked=${o.lockSolved}
              @change=${(e: Event) => void this.setLock((e.target as HTMLInputElement).checked)}
            /><span></span>
          </label>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-options": GqOptions;
  }
}
