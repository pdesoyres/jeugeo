import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.ts";
import { ApiError } from "../lib/http-error.ts";

// Session handling via a signed cookie. It holds the account signed in on this
// device, which of its profiles is playing — one account at a time, several
// profiles inside it (family style) — and when that account last proved who it is.
// Signing/verification uses SESSION_SECRET (registered on @fastify/cookie in
// server.ts). Nothing here touches the database; the guards in auth/guards.ts do
// that.

const MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days
// Cookies are Secure and `__Host-` prefixed: production is https, and dev is served
// over https by Vite (see vite.config.ts), so the browser always accepts them. The
// `__Host-` prefix locks the cookie to this exact host with Path=/ and no Domain —
// but the browser only honours the prefix on a Secure cookie, so the two options
// travel together, hence COOKIE_SECURE=false (dev over plain http) dropping both.
const SECURE = config.auth.cookieSecure;
/** Prefix shared by every cookie the app sets, so they are consistent as a family. */
export const COOKIE_PREFIX = SECURE ? "__Host-" : "";
const COOKIE = `${COOKIE_PREFIX}session`;

/**
 * The account signed in on this device, the profile currently playing, and `at`:
 * when the account last authenticated (epoch seconds). Sensitive operations demand
 * a recent `at` — see {@link requireFreshAuth}.
 */
export interface SessionState {
  accountId: string;
  profileId: string | null;
  at: number;
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: SECURE,
  path: "/",
  signed: true,
  maxAge: MAX_AGE_S,
} as const;

/** Current time in epoch seconds, the unit `at` is stored in. */
export function nowS(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Parse and validate the signed session cookie. Returns null when absent/invalid.
 * Older cookie shapes are upgraded on read so nobody gets logged out by a deploy:
 * a bare user id (the very first format), then `{ ids, cur }` (the multi-account
 * format) — both resolve to their active account, with no profile chosen yet.
 *
 * A cookie without `at` (every cookie issued before the step-up flow existed) reads
 * as `at: 0`, i.e. "authenticated long ago": nobody is signed out by the deploy, and
 * the first sensitive operation asks to confirm. Fail-safe rather than fail-open.
 */
export function readSession(req: FastifyRequest): SessionState | null {
  const raw = req.cookies[COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const value = unsigned.value;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { accountId: value, profileId: null, at: 0 }; // legacy: a bare account id
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.accountId === "string")
    return {
      accountId: obj.accountId,
      profileId: typeof obj.profileId === "string" ? obj.profileId : null,
      at: typeof obj.at === "number" ? obj.at : 0,
    };

  // Legacy: the multi-account cookie `{ ids: string[], cur: number }`.
  if (Array.isArray(obj.ids)) {
    const ids = obj.ids.filter((x): x is string => typeof x === "string");
    const cur = typeof obj.cur === "number" && obj.cur >= 0 && obj.cur < ids.length ? obj.cur : 0;
    const accountId = ids[cur];
    if (accountId) return { accountId, profileId: null, at: 0 };
  }
  return null;
}

/** Persist a session state. */
export function writeSession(reply: FastifyReply, state: SessionState): SessionState {
  reply.setCookie(COOKIE, JSON.stringify(state), cookieOpts);
  return state;
}

export function clearSession(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: "/", secure: SECURE });
}

/**
 * Sign in: replace whatever was on this device with this account (and profile).
 * Signing in *is* an authentication, so the freshness window starts now.
 */
export function startSession(
  reply: FastifyReply,
  accountId: string,
  profileId: string | null,
): SessionState {
  return writeSession(reply, { accountId, profileId, at: nowS() });
}

/**
 * Record that the account just proved who it is again (a password re-entry, or a
 * round-trip through an already linked IdP), which reopens the freshness window.
 */
export function touchAuth(req: FastifyRequest, reply: FastifyReply): SessionState | null {
  const state = readSession(req);
  if (!state) return null;
  return writeSession(reply, { ...state, at: nowS() });
}

/**
 * The session's authentication timestamp. Anything that rewrites the cookie for a
 * reason *other* than authenticating (switching profile, resolving the active one)
 * must pass this through rather than start a new window.
 */
export function authAt(req: FastifyRequest): number {
  return readSession(req)?.at ?? 0;
}

/** Whether this session authenticated recently enough for a sensitive operation. */
export function isFreshAuth(req: FastifyRequest): boolean {
  const state = readSession(req);
  if (!state) return false;
  return nowS() - state.at <= config.auth.reauthMaxAgeS;
}

/**
 * Demand a recent authentication. Called inside the handlers that need it rather
 * than as a blanket preHandler: most of the account routes (picking a profile,
 * renaming one) are not sensitive, and gating them all would turn a family app into
 * a chore.
 */
export function requireFreshAuth(req: FastifyRequest): void {
  if (!isFreshAuth(req))
    throw new ApiError(403, "reauth_required", "Confirmez votre identité pour continuer.");
}
