# CLAUDE.md

## Always verify after writing code

**After any change to source code, you MUST run formatting, typechecking, and
linting before considering the task complete.** This is not optional — run all
three every time, even for small edits, and fix everything they report.

```sh
pnpm format      # oxfmt — format the whole workspace
pnpm typecheck   # tsc across all packages (pnpm -r typecheck)
pnpm lint        # oxlint
```

Notes:

- Use `pnpm lint:fix` to auto-fix lint issues, then re-run `pnpm lint` to
  confirm nothing remains.
- Use `pnpm format:check` in CI-style checks; use `pnpm format` to apply.
- A change is only "done" once all three commands pass cleanly.

## Project layout

pnpm workspace monorepo (`type: module`):

- `jeugeo-backend` — Fastify service. In production it serves the built frontend
  and exposes the API under `/api` (health check at `/api/health`).
- `jeugeo-frontend` — Vite frontend (built via `pnpm build`). Home of the
  GéoQuizz game.

The game requires an account, and an account holds several **profiles** (family
style: one account, one player per profile). The e-mail is the account's unique
key; the profile name is unique across the whole base and is the identity shown
on the leaderboard. Games, records and the per-player options belong to the
**profile**, not to the account. Sessions use a signed cookie holding
`{ accountId, profileId }`; passwords are hashed with scrypt.

Accounts created before the e-mail migration still sign in with their old pseudo
(`users.login`) until they claim an e-mail on a blocking screen — the API refuses
game data with `email_required` until they do. Their pseudo became their first
profile. Once every account has claimed one, that login branch and the `login`
column can go.

The game's frontend modules (`jeugeo-frontend/src/game`) are layered:

- `app.ts` — bootstrap: registers the components and wires the global events.
- `core/` — the runtime everything sits on: shared types and tunables, the
  mutable game `context`, the session, the router, the `/api` client.
- `data/` — what content exists: the world data, continents, modes, and the
  capitals / cities / flags datasets (lazy-loaded and cached). The rivers are the
  exception: `rivers-world.ts` / `rivers-france.ts` are **generated** by
  `node scripts/build-rivers.mjs` and committed, because Natural Earth's river
  files carry no French names, split one river across several segments, and only
  cover France at 1:10m (~10 MB). Edit the curated lists in that script, re-run
  it, then `pnpm format` — never edit the generated modules by hand.
- `lib/` — helpers that touch no game state: `dom`, `geo` (pure scoring +
  distance), `audio`, `fx`. Nothing here imports `context`, `session` or `api`.
- `engine/` — the game itself: the turn loops (`play`, `place`), the end flow,
  the d3 map + labels, and `ui.ts`, the only bridge from game logic to the
  components (game modules never touch the DOM directly).
- `components/` — the Lit components (`<gq-*>`), driven through `engine/ui.ts`.

## Common commands

```sh
pnpm db:up         # start the local Postgres (docker compose)
pnpm db:migrate    # apply DB migrations (drizzle-kit)
pnpm db:generate   # generate a migration after editing the schema
pnpm dev           # run backend + frontend concurrently
pnpm build         # build the frontend
pnpm start         # start the backend (serves the built frontend; migrates on boot)
```

In dev, Vite serves the frontend (port 5173) and proxies `/api` to the backend
(port 8080). The backend runs pending migrations at startup.

## Configuration

Env is loaded by mise from `.env` (committed, non-secret) and `.env.local`
(uncommitted secrets — see `.env.local.example`). Backend config is read via
`@clevercloud/reglage` in `jeugeo-backend/src/config.ts`. Key values:
`DATABASE_URL` (Postgres; local docker-compose, prod = Clever Cloud add-on URI)
and `SESSION_SECRET` (signs the session cookie; has a dev default, set it in prod).

The DB schema lives in `jeugeo-backend/src/db/schema.ts` (drizzle); migrations
are generated into `src/db/migrations` and applied at startup. Note the physical
table behind `accounts` is still named `users` (renaming it would make drizzle-kit
emit a destructive DROP/CREATE, and production migrates unattended at boot) —
only the TypeScript names carry the account/profile vocabulary.

## Toolchain

- Node 24, pnpm 11 (pinned in `mise.toml`).
- Formatter: oxfmt. Linter: oxlint. TypeScript: 7.x.

## Deployment (Clever Cloud)

Deployed as a single Node.js app + a PostgreSQL add-on. Clever Cloud runs
`pnpm install` then the `build` script (frontend → `jeugeo-frontend/dist`), and
starts with `pnpm start` (the backend serves that dist and the API, and migrates
on boot). `CC_HEALTH_CHECK_PATH=/api/health` (see `.env`). Set `DATABASE_URL` to
the add-on's `POSTGRESQL_ADDON_URI` and `SESSION_SECRET` to a long random string.
Link the app with `clever link` to generate `.clever.json`.
