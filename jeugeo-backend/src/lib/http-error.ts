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
import { getLogger, loggableUrl } from "./logger.ts";

// Uniform API error handling. Every error the API returns — whether raised by a
// route, a plugin (rate limit, auth guard), schema validation, or an unexpected
// throw — is serialised to the SAME body shape so the frontend can rely on it:
//
//   { "status": 409, "code": "email_taken", "message": "…" }
//
// The `code` is what callers branch on, and the ONLY thing that decides what a
// visitor reads: the `message` is English and developer-facing (logs, curl, a
// second consumer some day), never displayed as is. The French copy lives in the
// frontend, keyed by these codes — jeugeo-frontend/src/game/core/errors.ts.
//
// Every code is declared once, in the catalogue below, with the status it carries;
// routes raise one with `apiError("email_taken")` rather than repeating either.

const log = getLogger("http-error");

/** The single body shape every API error response carries. */
export interface ApiErrorBody {
  /** The HTTP status, repeated in the body so a client holding only it can branch. */
  status: number;
  /** Stable, machine-readable code — what the frontend turns into words. */
  code: string;
  /** English, developer-facing. The user-facing copy is the frontend's business. */
  message: string;
}

/**
 * Every error code the API can answer, with its status and English message.
 *
 * The frontend mirrors this list of codes (never these messages) in its own copy
 * table; a code with no entry there falls back to a generic sentence, so adding one
 * here is safe, and renaming one is not.
 *
 * The OAuth round-trips report their own outcomes in a query string rather than a
 * body (they are navigations, not fetches — see routes/oauth.ts), so their codes
 * are not in here; the frontend table covers both.
 */
export const API_ERRORS = {
  // Generic, status-driven: raised by a plugin's 429, a bare guard, a failed schema.
  bad_request: [400, "The request is invalid."],
  validation_error: [400, "Some of the submitted values are invalid."],
  unauthorized: [401, "Sign in to continue."],
  forbidden: [403, "Access denied."],
  not_found: [404, "Resource not found."],
  rate_limited: [429, "Too many requests. Try again in a moment."],
  internal_error: [500, "Internal server error."],

  // Signing in
  invalid_credentials: [401, "Incorrect e-mail (or former nickname), or incorrect password."],
  /** The password just typed, on a session that is already signed in. */
  invalid_password: [401, "Incorrect password."],
  no_password: [400, "This account has no password: confirm with Google or GitHub."],
  reauth_required: [403, "This operation needs a recent authentication."],
  provider_disabled: [404, "This sign-in method is not configured on this server."],

  // Identity rules
  email_taken: [409, "This e-mail address already belongs to an account."],
  email_already_set: [409, "This account already has a verified e-mail address."],
  email_required: [403, "Add an e-mail address to your account to continue."],
  email_unverified: [403, "Confirm your e-mail address to continue."],
  identity_taken: [409, "This external account is already linked to another account."],
  provider_already_linked: [409, "This account is already linked to that provider."],
  password_already_set: [409, "This account already has a password."],
  method_not_linked: [404, "This sign-in method is not linked to this account."],
  last_auth_method: [409, "An account must keep at least one sign-in method."],
  // Ending a session that isn't this account's — or was ended a moment ago, from
  // another device or by its own expiry. Deliberately the same answer either way.
  no_such_session: [404, "This session does not exist."],

  // Proving an e-mail address: the activation link, and the relay that carries it.
  mail_unavailable: [503, "This server cannot send e-mail: no SMTP relay is configured."],
  mail_send_failed: [502, "The activation e-mail could not be sent. Try again."],
  verification_invalid: [400, "This activation link is not valid."],
  verification_expired: [410, "This activation link has expired."],
  verification_throttled: [
    429,
    "An e-mail was just sent. Wait a moment before asking for another.",
  ],

  // Resetting a forgotten password. Asking for a link never fails on the account's
  // account (see auth/password-reset.ts): only spending one can be refused.
  reset_invalid: [400, "This password reset link is not valid."],
  reset_expired: [410, "This password reset link has expired."],

  // Leaving. Asking mails a link and confirming spends it — the two keys deletion
  // takes (see auth/account-deletion.ts). `deletion_by_link` is the direct route
  // refusing an account that has a mailbox to confirm through.
  deletion_by_link: [409, "This account is deleted by confirming the link mailed to it."],
  deletion_invalid: [400, "This account deletion link is not valid."],
  deletion_expired: [410, "This account deletion link has expired."],
  deletion_throttled: [429, "An e-mail was just sent. Wait a moment before asking for another."],

  // Profiles
  profile_required: [403, "Choose a profile to play."],
  profile_name_taken: [409, "This profile name is already taken."],
  no_such_profile: [403, "This profile does not exist."],
  too_many_profiles: [409, "This account has reached its maximum number of profiles."],
  last_profile: [400, "An account must keep at least one profile."],
} as const satisfies Record<string, readonly [number, string]>;

/** A code the API can answer — the keys of {@link API_ERRORS}. */
export type ApiErrorCode = keyof typeof API_ERRORS;

/**
 * An error carrying the HTTP status and stable code to send to the client.
 * Raise it with {@link apiError} from a route, hook or plugin to produce the
 * uniform error body; anything else falls back to a status-derived code.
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

/**
 * The error to throw for a catalogued code: `throw apiError("email_taken")`.
 * `message` overrides the catalogue's when the sentence needs a detail only the
 * call site knows (which provider is missing, how many profiles are allowed).
 */
export function apiError(code: ApiErrorCode, message?: string): ApiError {
  const [status, fallback] = API_ERRORS[code];
  return new ApiError(status, code, message ?? fallback);
}

// The code a status alone implies, for errors that carry none of their own (a
// plugin's 429, a bare 401). Endpoint-specific errors set both explicitly.
const GENERIC_CODES: Record<number, ApiErrorCode> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  429: "rate_limited",
};

/** The generic code for a status: a known client-error code, else internal_error. */
export function codeForStatus(status: number): ApiErrorCode {
  return GENERIC_CODES[status] ?? (status >= 500 ? "internal_error" : "bad_request");
}

/** The uniform body for a status and code, with the catalogue's message. */
function body(status: number, code: ApiErrorCode, message?: string): ApiErrorBody {
  return { status, code, message: message ?? API_ERRORS[code][1] };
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
      void reply.code(err.statusCode).send({
        status: err.statusCode,
        code: err.code,
        message: err.message,
      } satisfies ApiErrorBody);
      return;
    }

    // Request body/params/query failed Zod validation -> a generic 400. The detail
    // stays in the log: the client knows its own form better than we do. The URL
    // goes in without its query string (see loggableUrl), and the issues carry the
    // shape of what failed rather than what was submitted.
    if (hasZodFastifySchemaValidationErrors(err)) {
      log.info({ url: loggableUrl(req.url), issues: err.validation }, "Request failed validation");
      void reply.code(400).send(body(400, "validation_error"));
      return;
    }

    // A response failed its own schema, or any 5xx / unknown throw: a server bug.
    // Log the real detail; hide it from the client behind a generic 500.
    const status = err.statusCode ?? 500;
    if (isResponseSerializationError(err) || status >= 500) {
      log.error({ err, url: loggableUrl(req.url) }, "Unhandled server error");
      void reply.code(500).send(body(500, "internal_error"));
      return;
    }

    // A client error raised by Fastify or a plugin (e.g. the 429 the rate limiter
    // throws): map its status to a generic code and message.
    void reply.code(status).send(body(status, codeForStatus(status)));
  });
}
