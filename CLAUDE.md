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

## Common commands

```sh
pnpm dev           # run backend + frontend concurrently
pnpm build         # build the frontend
pnpm start         # start the backend (serves the built frontend)
```

In dev, Vite serves the frontend (port 5173) and proxies `/api` to the backend
(port 8080).

## Configuration

Env is loaded by mise from `.env` (committed, non-secret) and `.env.local`
(uncommitted secrets — see `.env.local.example`). Backend config is read via
`@clevercloud/reglage` in `jeugeo-backend/src/config.ts`.

## Toolchain

- Node 24, pnpm 11 (pinned in `mise.toml`).
- Formatter: oxfmt. Linter: oxlint. TypeScript: 7.x.

## Deployment (Clever Cloud)

Deployed as a single Node.js app. Clever Cloud runs `pnpm install` then the
`build` script (frontend → `jeugeo-frontend/dist`), and starts with `pnpm start`
(the backend serves that dist and the API). `CC_HEALTH_CHECK_PATH=/api/health`
(see `.env`). Link the app with `clever link` to generate `.clever.json`.
