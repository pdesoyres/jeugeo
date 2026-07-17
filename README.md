# GéoQuizz

Jeu de géographie (SPA). Monorepo pnpm avec deux packages :

- **`jeugeo-frontend`** — le jeu, construit avec Vite + Lit (composants +
  routeur `@lit-labs/router` pour le deep linking).
- **`jeugeo-backend`** — service Fastify qui sert le frontend construit et
  expose l'API sous `/api` (health check sur `/api/health`).

Comptes obligatoires (inscription/connexion) : les parties, records et le
classement entre joueurs sont stockés en **PostgreSQL**. Déployé sur Clever Cloud.

## Démarrer

```sh
mise install       # Node 24 + pnpm 11 (ou installez-les vous-même)
pnpm install
pnpm db:up         # Postgres local (docker compose)
pnpm db:migrate    # applique les migrations
pnpm dev           # backend (:8080) + frontend Vite (:5173)
```

Le frontend est servi par Vite en dev, qui proxifie `/api` vers le backend.

## Scripts

```sh
pnpm build         # construit le frontend dans jeugeo-frontend/dist
pnpm start         # démarre le backend (sert le dist + l'API)
pnpm typecheck     # tsc sur tous les packages
pnpm lint          # oxlint
pnpm format        # oxfmt
```

## Structure

```
jeugeo/
├─ jeugeo-frontend/   # Vite + le jeu GéoQuizz
├─ jeugeo-backend/    # Fastify (reverse proxy + API)
├─ package.json       # scripts workspace
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
└─ mise.toml
```
