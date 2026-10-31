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
mise install       # Node 26 + pnpm 12 (ou installez-les vous-même)
cp mise.local.toml.example mise.local.toml   # charge .env / .env.local
cp .env.local.example .env.local             # puis remplissez les secrets
pnpm install
pnpm db:up         # Postgres local (docker compose)
pnpm db:migrate    # applique les migrations
pnpm dev           # backend (:8080) + frontend Vite (:5173)
```

Le frontend est servi par Vite en dev, qui proxifie `/api` vers le backend.

`mise.local.toml` est la seule chose qui injecte les fichiers dotenv dans
l'environnement, et il n'est pas committé : `mise.toml` est lu par Clever Cloud
au déploiement, et une valeur dotenv chargée par mise **écrase** la variable
posée par la plateforme. Sans lui le backend n'a pas de `DATABASE_URL` et refuse
de démarrer — c'est voulu.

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
├─ mise.toml                # Node + pnpm + tâches build/run — lu par Clever Cloud (runtime Linux)
└─ mise.local.toml.example  # à copier : charge .env / .env.local en dev
```
