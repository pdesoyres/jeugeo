// The end-of-game recap as a Lit component, shown inside the question cartouche:
// the final score, per-mode stat lines, records, the mode leaderboard and the
// replay/menu/stats actions. It subscribes to the $recap store (filled by the
// game flow in engine/end.ts) and re-renders itself. Two of its three actions are
// links (the menu, the mode's stats); replaying emits a bubbling event, since it
// starts a game rather than opening a page.
import { css, html, LitElement, nothing } from "lit";
import { customElement } from "lit/decorators.js";
import { MultiStoreController } from "@nanostores/lit";
import { paths } from "../core/router.ts";
import { $cards, $recap } from "../core/stores.ts";
import type { RecapData } from "../core/types.ts";
import { cartouche } from "./cartouche.ts";
import "../../design-system/components/gq-button.ts";

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-recap")
export class GqRecap extends LitElement {
  private stores = new MultiStoreController(this, [$recap, $cards]);

  static override styles = [
    cartouche,
    css`
      .rc-title {
        font-size: 11px;
        color: var(--muted);
        text-transform: uppercase;
        letter-spacing: 1.5px;
      }
      .rc-score {
        font-family: var(--serif);
        font-size: 36px;
        font-weight: 600;
        color: var(--accent);
        line-height: 1.05;
        margin: 3px 0;
      }
      .rc-line {
        font-size: 13px;
        color: var(--text);
      }
      .rc-sub {
        font-size: 12px;
        color: var(--muted);
        margin-top: 2px;
      }
      .rc-record {
        font-size: 14px;
        font-weight: 800;
        margin-top: 6px;
      }
      .rc-record.perso {
        color: var(--warn);
      }
      .rc-record.global {
        color: var(--accent);
      }
      .rc-board {
        margin-top: 10px;
        text-align: left;
      }
      .rc-board-title {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: var(--muted);
        margin-bottom: 4px;
      }
      .rc-board ol {
        list-style: none;
        margin: 0;
        padding: 0;
        max-height: 150px;
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .rc-board li {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 8px;
        border-radius: 7px;
        font-size: 13px;
      }
      .rc-board li.me {
        background: rgba(227, 162, 59, 0.2);
        font-weight: 700;
      }
      .rc-board .rk {
        width: 22px;
        text-align: center;
        color: var(--muted);
      }
      .rc-board .nm {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .rc-board .sc {
        font-variant-numeric: tabular-nums;
        color: var(--accent);
        font-weight: 700;
      }
      .rc-actions {
        display: flex;
        gap: 6px;
        justify-content: center;
        margin-top: 10px;
      }
      .rc-actions gq-button::part(control) {
        font-size: 13px;
        border: 1px solid var(--line);
        background: var(--panel-2);
        color: var(--text);
        border-radius: 9px;
        padding: 7px 11px;
        font-weight: 600;
      }
      .rc-actions gq-button.go::part(control) {
        background: var(--accent);
        color: var(--on-accent);
        border: none;
      }
      .rc-actions gq-button:hover::part(control) {
        border-color: var(--accent);
      }
    `,
  ];

  private emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private renderRecord(record: RecapData["record"]) {
    if (record === "global")
      return html`<div class="rc-record global">🏆 Nouveau record du monde !</div>`;
    if (record === "perso")
      return html`<div class="rc-record perso">🥇 Nouveau record personnel !</div>`;
    return nothing;
  }

  // Shown only while the recap is the active cartouche card.
  protected override willUpdate(): void {
    this.hidden = $cards.get() !== "recap";
  }

  override render() {
    const [data] = this.stores.values;
    if (!data) return nothing;
    const { heading, score, lines, sub, record, board, me, continent } = data;
    return html`
      <div class="rc-title">Partie terminée — ${heading}</div>
      <div class="rc-score">${score} pts</div>
      ${lines.map((line) => html`<div class="rc-line">${line}</div>`)}
      <div class="rc-sub">${sub}</div>
      ${this.renderRecord(record)}
      <div class="rc-board">
        <div class="rc-board-title">Classement — ${heading}</div>
        <ol>
          ${board.map(
            (o, i) => html`
              <li class=${o.name === me ? "me" : ""}>
                <span class="rk">${i < 3 ? MEDALS[i] : i + 1}</span>
                <span class="nm">${o.name}</span>
                <span class="sc">${o.value}</span>
              </li>
            `,
          )}
        </ol>
      </div>
      <div class="rc-actions">
        <!-- Replaying restarts the mode in place; the two others leave for a page. -->
        <gq-button class="go" @click=${() => this.emit("gq-replay", continent)}>
          ↻ Rejouer
        </gq-button>
        <gq-button href=${paths.menu}>≡ Continent</gq-button>
        <gq-button href=${paths.stats(continent)}>📊 Stats</gq-button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-recap": GqRecap;
  }
}
