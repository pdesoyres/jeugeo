// Game options: attempts per zone, and whether played zones stay locked. They
// belong to the profile playing (not to the account), so everyone in a family can
// pick their own difficulty; saved via the API.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { currentProfileName, getOptions, setOptions } from "../game/core/session.ts";
import { GqScreen } from "../game/components/gq-screen.ts";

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
      <div class="page">
        <div class="page-inner">
          <h2 class="page-title">⚙️ Options</h2>
          <p class="page-sub">Réglages du profil <b>${currentProfileName() ?? ""}</b></p>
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
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-options": GqOptions;
  }
}
