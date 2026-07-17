import { shutdown } from "@clevercloud/scribe";
import { config } from "./config.ts";
import { ensureMigrated } from "./db/migrate.ts";
import { getLogger } from "./lib/logger.ts";
import { buildServer } from "./server.ts";

// Backend entrypoint: resolve & log the configuration, then start the HTTP
// server. The server module owns wiring (routes, static serving); this module
// owns the process lifecycle (listen, shutdown).

const log = getLogger();

// Log the resolved configuration up front (reglage masks secret values).
log.info(`Configuration resolved:\n${config.toString()}`);

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? "0.0.0.0";

const server = await buildServer();

try {
  await server.listen({ port, host });
  log.info({ host, port }, "Server listening");
} catch (err) {
  log.error({ err }, "Server failed to start");
  await shutdown();
  process.exit(1);
}

// Bring the schema up to date in the background, retrying until the database is
// reachable. Non-blocking: a missing database never delays startup.
ensureMigrated();

// Graceful shutdown: close the server, flush the logger.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log.info({ signal }, "Received shutdown signal, shutting down");
    server
      .close()
      .then(() => shutdown())
      .then(
        () => process.exit(0),
        () => process.exit(1),
      );
  });
}
