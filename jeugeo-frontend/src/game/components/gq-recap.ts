// The end-of-game recap as a Lit component, shown inside the question cartouche:
// the final score, per-mode stat lines, records, the mode leaderboard and the
// replay/menu/stats actions. The game flow (engine/end.ts) computes the numbers
// and drives this through its reactive properties; the action buttons emit
// bubbling events the app wires to the router.
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { LeaderboardEntry } from "../core/types.ts";
import { cartouche } from "./cartouche.ts";

/** A new record beaten by this game, if any: world (global) or personal (perso). */
export type RecapRecord = "global" | "perso" | null;

/** Everything the recap needs about a finished game; filled in one go via `setRecap`. */
export interface RecapData {
  /** Title line (the mode label), also reused as the leaderboard heading. */
  heading: string;
  score: number;
  /** Primary stat lines (one `.rc-line` each). */
  lines: string[];
  /** The muted sub-line under the stats. */
  sub: string;
  /** Which record, if any, this game just beat. */
  record: RecapRecord;
  /** The mode leaderboard rows (pre-sorted by the API). */
  board: LeaderboardEntry[];
  /** The current player's login, to highlight their row. */
  me: string;
  /** The mode key, carried in the replay/stats events so the app can route. */
  continent: string;
}

const MEDALS = ["🥇", "🥈", "🥉"];

@customElement("gq-recap")
export class GqRecap extends LitElement implements RecapData {
  // See RecapData above for what each of these holds.
  @property() heading = "";
  @property({ type: Number }) score = 0;
  @property({ attribute: false }) lines: string[] = [];
  @property() sub = "";
  @property() record: RecapRecord = null;
  @property({ attribute: false }) board: LeaderboardEntry[] = [];
  @property() me = "";
  @property() continent = "";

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
      .rc-actions button {
        font: inherit;
        font-size: 13px;
        cursor: pointer;
        border: 1px solid var(--line);
        background: var(--panel-2);
        color: var(--text);
        border-radius: 9px;
        padding: 7px 11px;
        font-weight: 600;
      }
      .rc-actions button.go {
        background: var(--accent);
        color: var(--on-accent);
        border: none;
      }
      .rc-actions button:hover {
        border-color: var(--accent);
      }
    `,
  ];

  private emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private renderRecord() {
    if (this.record === "global")
      return html`<div class="rc-record global">🏆 Nouveau record du monde !</div>`;
    if (this.record === "perso")
      return html`<div class="rc-record perso">🥇 Nouveau record personnel !</div>`;
    return nothing;
  }

  override render() {
    return html`
      <div class="rc-title">Partie terminée — ${this.heading}</div>
      <div class="rc-score">${this.score} pts</div>
      ${this.lines.map((line) => html`<div class="rc-line">${line}</div>`)}
      <div class="rc-sub">${this.sub}</div>
      ${this.renderRecord()}
      <div class="rc-board">
        <div class="rc-board-title">Classement — ${this.heading}</div>
        <ol>
          ${this.board.map(
            (o, i) => html`
              <li class=${o.login === this.me ? "me" : ""}>
                <span class="rk">${i < 3 ? MEDALS[i] : i + 1}</span>
                <span class="nm">${o.login}</span>
                <span class="sc">${o.value}</span>
              </li>
            `,
          )}
        </ol>
      </div>
      <div class="rc-actions">
        <button class="go" @click=${() => this.emit("gq-replay", this.continent)}>↻ Rejouer</button>
        <!-- "≡ Continent" leaves the game back to the menu: reuse the toolbar's gq-quit. -->
        <button @click=${() => this.emit("gq-quit")}>≡ Continent</button>
        <button @click=${() => this.emit("gq-recap-stats", this.continent)}>📊 Stats</button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-recap": GqRecap;
  }
}
