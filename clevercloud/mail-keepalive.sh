#!/bin/bash -l
# Clever Cloud runs crons outside the application's environment: load it, then
# move to the backend so the script resolves its imports as `pnpm start` does.
# The Linux runtime puts Node there through mise, so ask mise for it rather than
# trusting the cron's PATH to carry it.
set -euo pipefail
source /home/bas/applicationrc
cd "${APP_HOME}/jeugeo-backend"
exec mise exec -- node src/scripts/mail-keepalive.ts
