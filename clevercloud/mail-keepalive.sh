#!/bin/bash -l
# Clever Cloud runs crons outside the application's environment: load it, then
# move to the backend so the script resolves its imports as `pnpm start` does.
set -euo pipefail
source /home/bas/applicationrc
cd "${APP_HOME}/jeugeo-backend"
exec node src/scripts/mail-keepalive.ts
