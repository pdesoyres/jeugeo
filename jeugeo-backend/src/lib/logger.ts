import { getLogger, setup } from "@clevercloud/scribe";
import { config } from "../config.ts";

// Structured logging via scribe (Pino under the hood). Configured once here, at
// module load, so getLogger() is ready before the first call. Kept independent
// of Fastify: the rest of the codebase logs through scribe rather than the
// request logger, so nothing outside server.ts depends on Fastify.
//
// The severity threshold comes from config (LOG_LEVEL, default "info"); set
// LOG_PRETTY=true for human-readable output in dev (production stays JSON on
// stdout/stderr).
setup({
  resolveModule: false,
  stdio: {
    level: config.log.level,
    pretty: process.env.LOG_PRETTY === "true",
  },
});

export { getLogger };
