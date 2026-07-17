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
  WEBSITE_URL: {
    schema: z.url().default("http://localhost:8080"),
    documentation: "Public website URL (used for absolute links / metadata).",
    tags: ["links"],
  },
  DATABASE_URL: {
    schema: z.string().min(1),
    secret: true,
    documentation:
      "PostgreSQL connection string. Local dev uses the docker-compose service; " +
      "production uses the Clever Cloud PostgreSQL add-on URI.",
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
};

export interface AppConfig {
  log: {
    level: LogLevel;
  };
  links: {
    website: string;
  };
  db: {
    url: string;
  };
  auth: {
    sessionSecret: string;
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

  return {
    log: {
      level: resolved.get("LOG_LEVEL"),
    },
    links: {
      website: resolved.get("WEBSITE_URL"),
    },
    db: {
      url: resolved.get("DATABASE_URL"),
    },
    auth: {
      sessionSecret: resolved.get("SESSION_SECRET"),
    },
    toString: () => resolved.toString(),
  };
}

/** Application config singleton, resolved once from the environment at import. */
export const config = loadConfig();
