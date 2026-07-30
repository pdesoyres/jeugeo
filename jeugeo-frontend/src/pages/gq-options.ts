// Game options: attempts per zone, and whether played zones stay locked. They
// belong to the profile playing (not to the account), so everyone in a family can
// pick their own difficulty; saved via the API.
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { base } from "../design-system/styles/base.ts";
import { toastError } from "../core/errors.ts";
import { currentProfileName, getOptions, setOptions } from "../core/session.ts";
import "../design-system/components/gq-segmented.ts";
import "../design-system/components/gq-spinner.ts";
import "../design-system/components/gq-toggle.ts";
import "./components/gq-page.ts";

const ATTEMPTS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));

/** The two rows, and what each is saved under. */
type Row = "attempts" | "lockSolved";

@customElement("gq-options")
export class GqOptions extends LitElement {
  static override styles = [
    base,
    css`
      /* Level 3 — one option per row, ruled off from the next. */
      :host {
        --gq-options-row-padding: var(--gq-space-xl) var(--gq-space-2xs);
        --gq-options-row-gap: var(--gq-space-xl);
        --gq-options-rule-color: var(--gq-color-border);
        --gq-options-label-font-size: var(--gq-font-size-lead);
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--gq-options-row-gap);
        padding: var(--gq-options-row-padding);
        border-bottom: var(--gq-border-width) solid var(--gq-options-rule-color);
      }
      .row:last-of-type {
        border-bottom: none;
      }
      .label b {
        display: block;
        font-size: var(--gq-options-label-font-size);
      }
      .label small {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-font-size-small);
      }
      /* Beside the control it belongs to, on the side the eye is already on. */
      .row gq-spinner {
        color: var(--gq-color-text-muted);
        font-size: var(--gq-options-label-font-size);
        margin-left: auto;
      }
    `,
  ];

  /**
   * The row whose value is on its way to the server, or null.
   *
   * There is no button to put a spinner in here: the control *is* the action, and it
   * has already moved — a switch shows its new position the moment it is flipped. So
   * what is left unsaid is exactly the part that takes time, and the row says it.
   */
  @state() private saving: Row | null = null;

  // No form and no submit button here: a switch flipped is saved on the spot, so a
  // refusal has nowhere to sit on the page — it is said in a toast, and the control
  // goes back to what the server still holds.
  private async save(row: Row, attempts: number, lockSolved: boolean): Promise<void> {
    this.saving = row;
    try {
      await setOptions(attempts, lockSolved);
    } catch (err) {
      toastError(err);
    } finally {
      this.saving = null;
    }
    this.requestUpdate();
  }

  override render() {
    const o = getOptions();
    return html`
      <gq-page
        icon="gear"
        heading="Options"
        .sub=${html`Réglages du profil <b>${currentProfileName() ?? ""}</b>`}
      >
        <div class="row" aria-busy=${this.saving === "attempts"}>
          <div class="label">
            <b>Nombre d'essais</b><small>Tentatives autorisées par pays</small>
          </div>
          ${this.saving === "attempts" ? html`<gq-spinner></gq-spinner>` : nothing}
          <gq-segmented
            label="Nombre d'essais"
            .segments=${ATTEMPTS}
            value=${String(o.attempts)}
            @select=${(e: CustomEvent<string>) =>
              void this.save("attempts", Number(e.detail), o.lockSolved)}
          ></gq-segmented>
        </div>
        <div class="row" aria-busy=${this.saving === "lockSolved"}>
          <div class="label">
            <b>Verrouiller les pays joués</b>
            <small>Les pays trouvés ou ratés restent marqués et non cliquables ensuite</small>
          </div>
          ${this.saving === "lockSolved" ? html`<gq-spinner></gq-spinner>` : nothing}
          <gq-toggle
            label="Verrouiller les pays joués"
            ?checked=${o.lockSolved}
            @change=${(e: CustomEvent<boolean>) =>
              void this.save("lockSolved", o.attempts, e.detail)}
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
