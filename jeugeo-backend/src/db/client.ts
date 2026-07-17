import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { config } from "../config.ts";
import { getLogger } from "../lib/logger.ts";
import * as schema from "./schema.ts";

// The database client singleton: a single pg connection pool wrapped by Drizzle,
// shared across the app. Import `db` and run typed queries against `schema`.
//
// SSL: the Clever Cloud add-on may require it — append `?sslmode=require` to
// DATABASE_URL in production; node-postgres honours it from the URI.
const log = getLogger("db");

const pool = new pg.Pool({ connectionString: config.db.url });

// The pool emits 'error' on idle clients (e.g. the database went away). Without a
// listener node-postgres rethrows it as an uncaught exception and crashes the
// process — but the server must survive a database that is down, so we just log
// it and let the pool recover on the next query.
pool.on("error", (err) => log.warn({ err }, "Idle database client error"));

export const db = drizzle(pool, { schema });

/** Checks database connectivity with a trivial query. Returns false (never throws). */
export async function pingDb(): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch (err) {
    log.debug({ err }, "Database ping failed");
    return false;
  }
}
