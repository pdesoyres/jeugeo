// Player management: create, select or delete the active player. Text bindings
// are auto-escaped by Lit, so no manual escaping is needed.
import { html } from "lit";
import { customElement, query } from "lit/decorators.js";
import { renderPlayerChip } from "../hud.ts";
import { navigate, paths } from "../router.ts";
import { addPlayer, currentPlayer, deleteCurrentPlayer, selectPlayer, store } from "../store.ts";
import { GqScreen } from "./gq-screen.ts";

@customElement("gq-players")
export class GqPlayers extends GqScreen {
  @query("#pl-name") private nameInput!: HTMLInputElement;

  private add(): void {
    addPlayer(this.nameInput.value.trim());
    renderPlayerChip();
    navigate(paths.menu);
  }

  private select(id: string): void {
    selectPlayer(id);
    renderPlayerChip();
    navigate(paths.menu);
  }

  private deletePlayer(): void {
    if (
      confirm(`Supprimer « ${currentPlayer().name} » et toutes ses parties ? Action irréversible.`)
    ) {
      deleteCurrentPlayer();
      renderPlayerChip();
      this.requestUpdate();
    }
  }

  override render() {
    const players = [...store.players].sort((a, b) => b.createdAt - a.createdAt);
    return html`
      <div class="card wide">
        <div class="card-head">
          <h2>Joueurs</h2>
          <button class="link-btn" @click=${() => navigate(paths.menu)}>✕ Fermer</button>
        </div>
        <div class="new-player">
          <input
            id="pl-name"
            type="text"
            maxlength="24"
            placeholder="Nouveau joueur (pseudo)…"
            autocomplete="off"
            @keydown=${(e: KeyboardEvent) => e.key === "Enter" && this.add()}
          />
          <button @click=${() => this.add()}>Créer</button>
        </div>
        <div class="player-list">
          ${players.map((p) => {
            const games = store.games.filter((gm) => gm.playerId === p.id).length;
            const active = p.id === store.currentId;
            return html`
              <div class="player-row ${active ? "active" : ""}" @click=${() => this.select(p.id)}>
                <span>${active ? "👤" : "🙂"}</span>
                <span class="pname">${p.name}</span>
                <span class="pmeta">${games} partie${games > 1 ? "s" : ""}</span>
                ${active ? html`<span class="badge">actuel</span>` : ""}
              </div>
            `;
          })}
        </div>
        <button class="link-btn danger" @click=${() => this.deletePlayer()}>
          🗑 Supprimer le joueur actuel (« ${currentPlayer().name} ») et ses parties
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "gq-players": GqPlayers;
  }
}
