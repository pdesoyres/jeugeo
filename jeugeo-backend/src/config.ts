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
  // POSTGRESQL_ADDON_URI, and nothing sets DATABASE_URL in production — so the
  // add-on is the only source there, and DATABASE_URL is the local one. It still
  // takes precedence rather than merely filling in for a missing DATABASE_URL,
  // because the two naming the same database is a contradiction and the platform
  // is the side that knows.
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
  SESSION_ENCRYPTION_KEYS: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation:
      "Keys encrypting the IP address and user agent stored with a session, as a " +
      "comma-separated list of `<id>:<secret>`. The FIRST one encrypts; every other " +
      "is still accepted for reading, which is what makes a rotation possible: put " +
      "the new key in front, keep the old one until the sessions that used it have " +
      "expired (30 days), then drop it. Ids are short, dot-free and permanent — each " +
      "stored value carries the id of the key that sealed it. Unset: a key derived " +
      'from SESSION_SECRET, which is always accepted last, under the id "s0".',
    tags: ["auth"],
  },
  PUBLIC_BASE_URL: {
    schema: z.url().default("https://localhost:5173"),
    documentation:
      "Public origin of the app. Used to build the OAuth redirect_uri (which must " +
      "match the provider console character for character) and the activation links " +
      "sent by e-mail. Every other redirection is a relative path.",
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
  SMTP_HOST: {
    schema: z.string().min(1).optional(),
    documentation:
      "SMTP relay host used to send the activation e-mails (Brevo: smtp-relay.brevo.com). " +
      "Sending is enabled only when the host, the credentials and MAIL_FROM are all set.",
    tags: ["mail"],
  },
  SMTP_PORT: {
    schema: z.coerce.number().int().min(1).max(65535).default(587),
    documentation:
      "SMTP port. 587 (the default) means STARTTLS; 465 switches to implicit TLS. " +
      "Either way the session is encrypted or nothing is sent: the STARTTLS upgrade " +
      "is required, not opportunistic, so a relay reachable only in the clear fails " +
      "the send rather than leaking the credentials and the links it carries.",
    tags: ["mail"],
  },
  SMTP_USER: {
    schema: z.string().min(1).optional(),
    documentation:
      "SMTP login (Brevo shows it as the relay's login, e.g. b35fa1001@smtp-brevo.com).",
    tags: ["mail"],
  },
  SMTP_PASSWORD: {
    schema: z.string().min(1).optional(),
    secret: true,
    documentation: "SMTP password (Brevo: the SMTP key, not the account password).",
    tags: ["mail"],
  },
  MAIL_FROM: {
    schema: z.email().optional(),
    documentation:
      "Address the activation e-mails are sent from. Must be a sender validated at " +
      "the provider, or every message is rejected.",
    tags: ["mail"],
  },
  MAIL_FROM_NAME: {
    schema: z.string().min(1).default("GéoQuizz"),
    documentation: "Display name shown next to MAIL_FROM in the recipient's inbox.",
    tags: ["mail"],
  },
  MAIL_KEEPALIVE_TO: {
    schema: z.email().optional(),
    documentation:
      "Where the scheduled keepalive message goes (scripts/mail-keepalive.ts). Defaults " +
      "to MAIL_FROM — set it whenever that sender has no mailbox, or every run bounces.",
    tags: ["mail"],
  },
  // --- What the wire says about the caller ----------------------------------
  // How deep X-Forwarded-For is believed, which is what decides `req.ip` — the key
  // every rate-limit bucket counts an anonymous request against, and the address a
  // session stores about a device. A count, never "trust the lot": the chain begins
  // with whatever the client wrote.
  TRUST_PROXY_HOPS: {
    schema: z.coerce.number().int().min(0).max(10).default(1),
    documentation:
      "Number of reverse proxies standing in front of this process. 1 (the default) is " +
      "the Clever Cloud edge: X-Forwarded-For is then read exactly one hop deep, so " +
      "`req.ip` is the address the edge observed rather than whatever a caller wrote in " +
      "front of it. 0 means nothing is in front — the socket address is the client, " +
      "which is what a process reached directly must use. Add one per extra proxy (a " +
      "CDN ahead of the platform, say); every hop trusted is a hop able to forge the " +
      "ones behind it.",
    tags: ["http"],
  },
  // --- Rate limiting -------------------------------------------------------
  // Four buckets, each a count over a window, and every one of them a knob: what a
  // sensible ceiling is depends on the deployment, not on the code (see
  // lib/rate-limit.ts for what each one covers).
  RATE_LIMIT_ENABLED: {
    schema: z.stringbool().default(true),
    documentation:
      "Whether the API is rate limited at all. Set to false to poke at the endpoints " +
      "from a script without being throttled — it switches every bucket below off at " +
      "once, and it is the only reason any of them can be bypassed.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_API_MAX: {
    schema: z.coerce.number().int().min(1).default(600),
    documentation:
      "Requests allowed under /api per window, per account (or per IP address when " +
      "nobody is signed in). The net under everything else: generous enough that only " +
      "a script trips it, since a family sharing one account shares one budget.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_API_WINDOW_S: {
    schema: z.coerce.number().int().min(1).default(60),
    documentation: "Length of the RATE_LIMIT_API_MAX window, in seconds.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_CREDENTIALS_MAX: {
    schema: z.coerce.number().int().min(1).default(10),
    documentation:
      "Attempts allowed per window on the endpoints that check a secret or spend a " +
      "mailed link (signing in, re-authenticating, changing the password, the OAuth " +
      "round-trips, the activation / reset / deletion links). The brute-force ceiling.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_CREDENTIALS_WINDOW_S: {
    schema: z.coerce.number().int().min(1).default(60),
    documentation: "Length of the RATE_LIMIT_CREDENTIALS_MAX window, in seconds.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_MAIL_MAX: {
    schema: z.coerce.number().int().min(1).default(5),
    documentation:
      "E-mails one subject may cause per window (signing up, claiming or correcting " +
      "an address, asking for another activation link, a password reset, a deletion " +
      "link). Guards the relay's quota and, above all, somebody else's inbox — which " +
      "is why it is counted per address as well as per asker.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_MAIL_WINDOW_S: {
    schema: z.coerce.number().int().min(1).default(900),
    documentation: "Length of the RATE_LIMIT_MAIL_MAX window, in seconds.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_ACCOUNT_MAX: {
    schema: z.coerce.number().int().min(1).default(20),
    documentation:
      "Mutations allowed per window on an account and its profiles (linking or " +
      "removing a sign-in method, closing a session, creating / renaming / deleting a " +
      "profile, deleting the account). Tighter than the API net, loose enough that " +
      "nobody clicking meets it.",
    tags: ["rate-limit"],
  },
  RATE_LIMIT_ACCOUNT_WINDOW_S: {
    schema: z.coerce.number().int().min(1).default(60),
    documentation: "Length of the RATE_LIMIT_ACCOUNT_MAX window, in seconds.",
    tags: ["rate-limit"],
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

/** One key that can decrypt what a session row holds about a device. */
export interface EncryptionKey {
  /** Travels inside every value this key seals, so a rotation can keep reading the old ones. */
  id: string;
  secret: string;
}

/** The id of the key derived from SESSION_SECRET — the one that needs no configuring. */
const FALLBACK_KEY_ID = "s0";

/**
 * The keys, newest first: the head seals, the whole list opens. Which is the whole of
 * what a rotation needs — put a new key in front, and yesterday's values keep opening
 * under the one behind it until they expire.
 *
 * The key derived from SESSION_SECRET is always appended, so a deployment that has
 * never configured any can still read what it wrote — and so dropping the last
 * explicit key is a return to the starting state rather than a wall.
 *
 * A malformed entry throws at boot rather than at the first sign-in: half a key
 * silently ignored would mean rows nobody can read afterwards.
 */
function encryptionKeys(raw: string | undefined, fallback: string): EncryptionKey[] {
  const keys: EncryptionKey[] = [];
  for (const entry of raw?.split(",") ?? []) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const sep = trimmed.indexOf(":");
    const id = trimmed.slice(0, sep).trim();
    const secret = trimmed.slice(sep + 1).trim();
    if (sep < 1 || !id || id.includes("."))
      throw new Error(
        `Invalid SESSION_ENCRYPTION_KEYS entry: expected <id>:<secret>, with a non-empty id carrying no dot.`,
      );
    if (id === FALLBACK_KEY_ID)
      throw new Error(
        `SESSION_ENCRYPTION_KEYS cannot use the id "${FALLBACK_KEY_ID}": it names the key derived from SESSION_SECRET.`,
      );
    if (keys.some((k) => k.id === id))
      throw new Error(`Duplicate key id "${id}" in SESSION_ENCRYPTION_KEYS.`);
    if (secret.length < 16)
      throw new Error(`The secret of key "${id}" is too short: 16 characters at the very least.`);
    keys.push({ id, secret });
  }
  keys.push({ id: FALLBACK_KEY_ID, secret: fallback });
  return keys;
}

/** Everything needed to send a message, present only when the whole set is configured. */
export interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  /** A validated sender at the relay, or every message bounces. */
  from: string;
  fromName: string;
  /** Where the keepalive goes: MAIL_KEEPALIVE_TO, or the sender itself. */
  keepaliveTo: string;
}

/**
 * One rate-limiting bucket: how many requests a subject may make, over how long.
 * What a subject is depends on the bucket — see lib/rate-limit.ts.
 */
export interface RateLimitBucket {
  max: number;
  windowS: number;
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
    /**
     * Keys for what a session row holds about a device (auth/session-crypto.ts),
     * newest first: the head seals, the whole list opens. Never empty — the last one
     * is derived from SESSION_SECRET.
     */
    encryptionKeys: EncryptionKey[];
    /**
     * Public origin, without a trailing slash. Used to build the OAuth redirect_uri
     * and the activation links that go out by e-mail — the two things that have to
     * be absolute, because they are followed from outside the app.
     */
    publicBaseUrl: string;
    reauthMaxAgeS: number;
    cookieSecure: boolean;
    /** null when the provider isn't configured: the routes and buttons then don't exist. */
    google: OAuthCreds | null;
    github: OAuthCreds | null;
  };
  /** null when the relay isn't configured: sign-ups are then refused, not silently dropped. */
  mail: MailConfig | null;
  http: {
    /**
     * How many reverse proxies stand in front of the app. proxy-addr walks
     * X-Forwarded-For that many hops back from the socket and no further, so `req.ip`
     * is the address the nearest proxy we trust observed; 0 leaves it the socket
     * address. See server.ts — everything reading `req.ip` rests on this.
     */
    trustProxyHops: number;
  };
  /**
   * How much of the API one subject may ask for. `enabled` false lifts every bucket
   * at once — the only way any of them is bypassed (see lib/rate-limit.ts).
   */
  rateLimit: {
    enabled: boolean;
    api: RateLimitBucket;
    credentials: RateLimitBucket;
    mail: RateLimitBucket;
    account: RateLimitBucket;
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

  // The whole set or nothing, exactly like an OAuth provider: a half-configured
  // relay would fail on the first sign-up rather than at boot.
  const smtpHost = resolved.get("SMTP_HOST");
  const smtpUser = resolved.get("SMTP_USER");
  const smtpPassword = resolved.get("SMTP_PASSWORD");
  const mailFrom = resolved.get("MAIL_FROM");

  return {
    log: {
      level: resolved.get("LOG_LEVEL"),
    },
    db: {
      url: dbUrl,
    },
    auth: {
      sessionSecret: resolved.get("SESSION_SECRET"),
      encryptionKeys: encryptionKeys(
        resolved.get("SESSION_ENCRYPTION_KEYS"),
        resolved.get("SESSION_SECRET"),
      ),
      // Trailing slashes would produce a double slash in the redirect_uri, which
      // the providers compare byte for byte.
      publicBaseUrl: resolved.get("PUBLIC_BASE_URL").replace(/\/+$/, ""),
      reauthMaxAgeS: resolved.get("AUTH_REAUTH_MAX_AGE_S"),
      cookieSecure: resolved.get("COOKIE_SECURE"),
      google: oauthCreds(resolved.get("GOOGLE_CLIENT_ID"), resolved.get("GOOGLE_CLIENT_SECRET")),
      github: oauthCreds(resolved.get("GITHUB_CLIENT_ID"), resolved.get("GITHUB_CLIENT_SECRET")),
    },
    http: {
      trustProxyHops: resolved.get("TRUST_PROXY_HOPS"),
    },
    rateLimit: {
      enabled: resolved.get("RATE_LIMIT_ENABLED"),
      api: {
        max: resolved.get("RATE_LIMIT_API_MAX"),
        windowS: resolved.get("RATE_LIMIT_API_WINDOW_S"),
      },
      credentials: {
        max: resolved.get("RATE_LIMIT_CREDENTIALS_MAX"),
        windowS: resolved.get("RATE_LIMIT_CREDENTIALS_WINDOW_S"),
      },
      mail: {
        max: resolved.get("RATE_LIMIT_MAIL_MAX"),
        windowS: resolved.get("RATE_LIMIT_MAIL_WINDOW_S"),
      },
      account: {
        max: resolved.get("RATE_LIMIT_ACCOUNT_MAX"),
        windowS: resolved.get("RATE_LIMIT_ACCOUNT_WINDOW_S"),
      },
    },
    mail:
      smtpHost && smtpUser && smtpPassword && mailFrom
        ? {
            host: smtpHost,
            port: resolved.get("SMTP_PORT"),
            user: smtpUser,
            password: smtpPassword,
            from: mailFrom,
            fromName: resolved.get("MAIL_FROM_NAME"),
            keepaliveTo: resolved.get("MAIL_KEEPALIVE_TO") ?? mailFrom,
          }
        : null,
    toString: () => resolved.toString(),
  };
}

/** Application config singleton, resolved once from the environment at import. */
export const config = loadConfig();
