// Game options: attempts per zone, and whether played zones stay locked. They
// belong to the profile playing (not to the account), so everyone in a family can
// pick their own difficulty; saved via the API.
import { css, html, LitElement } from "lit";
import { customElement } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { toastError } from "../game/core/errors.ts";
import { currentProfileName, getOptions, setOptions } from "../game/core/session.ts";
import "../design-system/components/gq-segmented.ts";
import "../design-system/components/gq-toggle.ts";
import "./components/gq-page.ts";

const ATTEMPTS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));

@customElement("gq-options")
export class GqOptions extends LitElement {
  static override styles = [
    base,
    css`
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding: 14px 4px;
        border-bottom: 1px solid var(--line);
      }
      .row:last-of-type {
        border-bottom: none;
      }
      .label b {
        display: block;
        font-size: 15px;
      }
      .label small {
        color: var(--muted);
        font-size: 12px;
      }
    `,
  ];

  // No form and no submit button here: a switch flipped is saved on the spot, so a
  // refusal has nowhere to sit on the page — it is said in a toast, and the control
  // goes back to what the server still holds.
  private async save(attempts: number, lockSolved: boolean): Promise<void> {
    try {
      await setOptions(attempts, lockSolved);
    } catch (err) {
      toastError(err);
    }
    this.requestUpdate();
  }

  override render() {
    const o = getOptions();
    return html`
      <gq-page
        heading="⚙️ Options"
        .sub=${html`Réglages du profil <b>${currentProfileName() ?? ""}</b>`}
      >
        <div class="row">
          <div class="label">
            <b>Nombre d'essais</b><small>Tentatives autorisées par pays</small>
          </div>
          <gq-segmented
            label="Nombre d'essais"
            .segments=${ATTEMPTS}
            value=${String(o.attempts)}
            @select=${(e: CustomEvent<string>) => void this.save(Number(e.detail), o.lockSolved)}
          ></gq-segmented>
        </div>
        <div class="row">
          <div class="label">
            <b>Verrouiller les pays joués</b>
            <small>Les pays trouvés ou ratés restent marqués et non cliquables ensuite</small>
          </div>
          <gq-toggle
            label="Verrouiller les pays joués"
            ?checked=${o.lockSolved}
            @change=${(e: CustomEvent<boolean>) => void this.save(o.attempts, e.detail)}
          ></gq-toggle>
        </div>
      </gq-page>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-options": GqOptions;
  }
}
