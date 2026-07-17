import type {
  FastifyBaseLogger,
  FastifyError,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from "fastify-type-provider-zod";
import { getLogger } from "./logger.ts";

// Uniform API error handling. Every error the API returns — whether raised by a
// route, a plugin (rate limit, auth guard), schema validation, or an unexpected
// throw — is serialised to the SAME body shape so the frontend can rely on it:
//
//   { "error": "<human-readable message>", "code": "<stable string code>" }
//
// The `code` is what callers branch on. Some codes are generic and status-driven
// (`not_found`, `rate_limited`, `internal_error`, …); others are endpoint-specific
// and raised by throwing an `ApiError`.

const log = getLogger("http-error");

/** The single body shape every API error response carries. */
export interface ApiErrorBody {
  /** Human-readable, user-facing message (French). */
  error: string;
  /** Stable, machine-readable code the frontend branches on. */
  code: string;
}

/**
 * An error carrying the HTTP status and stable code to send to the client.
 * Throw it from a route, hook, or plugin to produce the uniform error body with
 * an endpoint-specific `code`; anything else falls back to a status-derived code.
 */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

// Generic, status-driven codes and messages for errors that don't carry their
// own (a plugin's 429, a bare 401 guard, …). Endpoint-specific errors set both
// explicitly via ApiError and never fall through to these.
const GENERIC_CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  429: "rate_limited",
};

const GENERIC_MESSAGES: Record<number, string> = {
  400: "Requête invalide.",
  401: "Authentification requise.",
  403: "Accès refusé.",
  404: "Ressource introuvable.",
  429: "Trop de requêtes. Réessayez dans un instant.",
};

/** The generic code for a status: a known client-error code, else internal/error. */
export function codeForStatus(status: number): string {
  return GENERIC_CODES[status] ?? (status >= 500 ? "internal_error" : "error");
}

/**
 * Installs the app-wide error handler that renders every thrown error as the
 * uniform {@link ApiErrorBody}. Register once on the root instance; child plugins
 * (the API routes, the rate limiter) inherit it.
 */
export function registerErrorHandler<Logger extends FastifyBaseLogger>(
  app: FastifyInstance<
    RawServerDefault,
    RawRequestDefaultExpression,
    RawReplyDefaultExpression,
    Logger
  >,
): void {
  app.setErrorHandler((err: FastifyError, req, reply): void => {
    // Explicit, endpoint-specific error: trust its status and code.
    if (err instanceof ApiError) {
      void reply
        .code(err.statusCode)
        .send({ error: err.message, code: err.code } satisfies ApiErrorBody);
      return;
    }

    // Request body/params/query failed Zod validation -> a generic 400.
    if (hasZodFastifySchemaValidationErrors(err)) {
      void reply
        .code(400)
        .send({ error: "Requête invalide.", code: "validation_error" } satisfies ApiErrorBody);
      return;
    }

    // A response failed its own schema, or any 5xx / unknown throw: a server bug.
    // Log the real detail; hide it from the client behind a generic 500.
    const status = err.statusCode ?? 500;
    if (isResponseSerializationError(err) || status >= 500) {
      log.error({ err, url: req.url }, "Unhandled server error");
      void reply.code(500).send({
        error: "Erreur interne du serveur.",
        code: "internal_error",
      } satisfies ApiErrorBody);
      return;
    }

    // A client error raised by Fastify or a plugin (e.g. the 429 the rate limiter
    // throws): map its status to a generic code and message.
    void reply.code(status).send({
      error: GENERIC_MESSAGES[status] ?? err.message,
      code: codeForStatus(status),
    } satisfies ApiErrorBody);
  });
}
