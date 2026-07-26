import { createConfigBuilder } from "@clevercloud/reglage";
import type { StdioTransportConfig } from "@clevercloud/scribe";
import { z } from "zod";

/**
 * Severity threshold accepted by the logger. Sourced from scribe's transport
 * type (Pino's `Level`) so it can't drift from what `setup()` actually accepts.
 */
export type LogLevel = StdioTransportConfig["level"];

// scribe/Pino has no runtime list of level names, so we enumerate them here; the
// `satisfies` clause makes the compiler reject any value that isn't a LogLevel.
const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
] as const satisfies readonly LogLevel[];

// Application configuration, defined once as a schema and resolved from the
// environment via @clevercloud/reglage. Values are injected by mise from the
// dotenv files (see .env for non-secret options and .env.local for credentials).
const configSchema = {
  LOG_LEVEL: {
    schema: z.enum(LOG_LEVELS).default("info"),
    documentation: 'Minimum severity the logger emits. Set to "debug" for per-request tracing.',
    tags: ["log"],
  },
  // Clever Cloud injects the linked PostgreSQL add-on's URI as
  // POSTGRESQL_ADDON_URI. It takes precedence over DATABASE_URL: the runtime
  // loads the committed .env via Node's --env-file, so a DATABASE_URL set there
  // for local dev would otherwise shadow the add-on in production. This var is
  // absent from .env, so it only appears when the add-on is linked (production).
  POSTGRESQL_ADDON_URI: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation:
      "PostgreSQL connection string injected by the Clever Cloud add-on. When " +
      "present it takes precedence over DATABASE_URL. Unset in local dev.",
    tags: ["db"],
  },
  DATABASE_URL: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation:
      "PostgreSQL connection string. Local dev uses the docker-compose service. " +
      "In production POSTGRESQL_ADDON_URI (the add-on URI) takes precedence.",
    tags: ["db"],
  },
  SESSION_SECRET: {
    schema: z.string().min(1).default("dev-only-insecure-session-secret-change-me"),
    secret: true,
    documentation:
      "Secret used to sign the session cookie. Falls back to a dev default locally; " +
      "MUST be set to a long random string in production.",
    tags: ["auth"],
  },
  PUBLIC_BASE_URL: {
    schema: z.url().default("https://localhost:5173"),
    documentation:
      "Public origin of the app. Used only to build the OAuth redirect_uri, which " +
      "must match the provider console character for character. Every other " +
      "redirection is a relative path, so nothing else depends on this.",
    tags: ["auth"],
  },
  GOOGLE_CLIENT_ID: {
    schema: z.string().min(1).optional(),
    documentation:
      "Google OAuth client id (Cloud Console > Credentials > OAuth client ID, type " +
      "Web application). Google sign-in is enabled only when both halves are set.",
    tags: ["auth"],
  },
  GOOGLE_CLIENT_SECRET: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation: "Google OAuth client secret. Enables Google sign-in together with its id.",
    tags: ["auth"],
  },
  GITHUB_CLIENT_ID: {
    schema: z.string().min(1).optional(),
    documentation:
      "GitHub OAuth app client id (Settings > Developer settings > OAuth Apps). One " +
      "callback URL per app, so dev and production need two apps.",
    tags: ["auth"],
  },
  GITHUB_CLIENT_SECRET: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation: "GitHub OAuth app client secret. Enables GitHub sign-in together with its id.",
    tags: ["auth"],
  },
  AUTH_REAUTH_MAX_AGE_S: {
    schema: z.coerce.number().int().min(10).default(900),
    documentation:
      "How long an authentication stays 'fresh' (seconds). Sensitive operations " +
      "(linking/removing a sign-in method, changing the password, deleting the " +
      "account) ask to confirm your identity past this window. Set it to 10 in dev " +
      "to exercise the step-up path.",
    tags: ["auth"],
  },
  COOKIE_SECURE: {
    schema: z.stringbool().default(true),
    documentation:
      "Whether cookies are Secure (and `__Host-` prefixed). Set to false ONLY for " +
      "dev over plain http — the prefix is invalid without Secure, so it is dropped " +
      "everywhere at once. Fallback if the Google console refuses an https localhost " +
      "redirect URI.",
    tags: ["auth"],
  },
};

/** Client credentials of one OAuth provider, present only when both halves are configured. */
export interface OAuthCreds {
  id: string;
  secret: string;
}

/** Both halves or nothing: this is the single place where "provider enabled" is decided. */
function oauthCreds(id: string | undefined, secret: string | undefined): OAuthCreds | null {
  return id && secret ? { id, secret } : null;
}

export interface AppConfig {
  log: {
    level: LogLevel;
  };
  db: {
    url: string;
  };
  auth: {
    sessionSecret: string;
    /** Public origin, without a trailing slash. Only used to build the OAuth redirect_uri. */
    publicBaseUrl: string;
    reauthMaxAgeS: number;
    cookieSecure: boolean;
    /** null when the provider isn't configured: the routes and buttons then don't exist. */
    google: OAuthCreds | null;
    github: OAuthCreds | null;
  };
  /**
   * Human-readable dump of every resolved value, with `secret` options masked.
   * Delegates to reglage's own formatting — safe to log at startup.
   */
  toString(): string;
}

/**
 * Builds and validates the application config from the environment.
 * Throws an `InvalidConfigError` when a required value is missing or invalid.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const builder = createConfigBuilder(configSchema);
  builder.addSource("env", env);
  const resolved = builder.buildConfig();

  // The add-on URI (production) wins over DATABASE_URL (local dev). At least one
  // must be set, or the app has no database to talk to.
  const dbUrl = resolved.get("POSTGRESQL_ADDON_URI") ?? resolved.get("DATABASE_URL");
  if (!dbUrl) {
    throw new Error("No database URL configured: set POSTGRESQL_ADDON_URI or DATABASE_URL.");
  }

  return {
    log: {
      level: resolved.get("LOG_LEVEL"),
    },
    db: {
      url: dbUrl,
    },
    auth: {
      sessionSecret: resolved.get("SESSION_SECRET"),
      // Trailing slashes would produce a double slash in the redirect_uri, which
      // the providers compare byte for byte.
      publicBaseUrl: resolved.get("PUBLIC_BASE_URL").replace(/\/+$/, ""),
      reauthMaxAgeS: resolved.get("AUTH_REAUTH_MAX_AGE_S"),
      cookieSecure: resolved.get("COOKIE_SECURE"),
      google: oauthCreds(resolved.get("GOOGLE_CLIENT_ID"), resolved.get("GOOGLE_CLIENT_SECRET")),
      github: oauthCreds(resolved.get("GITHUB_CLIENT_ID"), resolved.get("GITHUB_CLIENT_SECRET")),
    },
    toString: () => resolved.toString(),
  };
}

/** Application config singleton, resolved once from the environment at import. */
export const config = loadConfig();
