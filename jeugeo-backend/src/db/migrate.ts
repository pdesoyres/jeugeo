import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { getLogger } from "../lib/logger.ts";
import { db } from "./client.ts";

const log = getLogger("migrate");

const migrationsFolder = fileURLToPath(new URL("./migrations", import.meta.url));

/**
 * Bring the schema up to date, retrying until the database is reachable. Runs in
 * the background so a database that is provisioned/linked after boot never delays
 * startup. Idempotent — Drizzle skips already-applied migrations.
 */
export function ensureMigrated(): void {
  const attempt = async (): Promise<void> => {
    try {
      await migrate(db, { migrationsFolder });
      log.info("Database schema up to date");
    } catch (err) {
      log.warn({ err }, "Migration failed; retrying in 5s (database not ready?)");
      setTimeout(() => void attempt(), 5000);
    }
  };
  void attempt();
}
