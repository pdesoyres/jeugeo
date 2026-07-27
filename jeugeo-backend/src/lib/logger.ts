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

/**
 * What of a request URL may be written to a log line: the path, and nothing of
 * the query string.
 *
 * Two of the URLs this app answers carry a live bearer credential in their query
 * — the activation link (`GET /api/auth/verify?token=…`) and the OAuth callback's
 * `?code=…` — and a log line is read by more people, kept for longer and copied
 * further than the request that made it ever was. The path is what a log is
 * consulted for anyway ("which route tripped, which one threw"), and it survives
 * whole: nothing secret ever travels in one here, only in a query or a body.
 *
 * Nothing else has to be silenced: Fastify's own request logging is off
 * (`disableRequestLogging`, server.ts), so the lines the app writes itself are
 * the only place a URL reaches the stream.
 */
export function loggableUrl(url: string): string {
  const query = url.indexOf("?");
  return query === -1 ? url : url.slice(0, query);
}
