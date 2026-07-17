// Game options: attempts per zone, and whether played zones stay locked.
import { html } from "lit";
import { customElement } from "lit/decorators.js";
import { navigate, paths } from "../router.ts";
import { options, saveStore, store } from "../store.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-options")
export class GqOptions extends GqScreen {
  private setAttempts(n: number): void {
    store.options = options();
    store.options.attempts = n;
    saveStore();
    this.requestUpdate();
  }

  private setLock(checked: boolean): void {
    store.options = options();
    store.options.lockSolved = checked;
    saveStore();
  }

  override render() {
    const o = options();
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
                  @click=${() => this.setAttempts(n)}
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
              @change=${(e: Event) => this.setLock((e.target as HTMLInputElement).checked)}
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
