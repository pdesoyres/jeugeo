// Postgres error inspection. Unique indexes are the real arbiters of "is this
// e-mail / pseudo free?" — a read-then-insert check races with a concurrent
// signup — so the routes also catch the violation and turn it into their own 409.

/**
 * The name of the constraint a unique violation (SQLSTATE 23505) hit, or null for
 * any other error. Drizzle wraps driver errors, so the cause chain is walked.
 */
export function uniqueViolation(err: unknown): string | null {
  let cur: unknown = err;
  for (let depth = 0; cur instanceof Error && depth < 5; depth++) {
    const e = cur as Error & { code?: unknown; constraint?: unknown };
    if (e.code === "23505") return typeof e.constraint === "string" ? e.constraint : "";
    cur = e.cause;
  }
  return null;
}
