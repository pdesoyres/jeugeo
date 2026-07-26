import type { FastifyReply, FastifyRequest } from "fastify";

// Session handling via a signed cookie. It holds the account signed in on this
// device and which of its profiles is playing — one account at a time, several
// profiles inside it (family style). Signing/verification uses SESSION_SECRET
// (registered on @fastify/cookie in server.ts). Nothing here touches the
// database; the guards in auth/guards.ts do that.

const MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days
// The session cookie is always Secure + `__Host-` prefixed: production is https,
// and dev is served over https by Vite (see vite.config.ts), so the browser always
// accepts it. The `__Host-` prefix locks the cookie to this exact host with Path=/
// and no Domain (the browser only honours it when Secure).
const SECURE = true;
const COOKIE = "__Host-session";

/** The account signed in on this device, and the profile currently playing. */
export interface SessionState {
  accountId: string;
  profileId: string | null;
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: SECURE,
  path: "/",
  signed: true,
  maxAge: MAX_AGE_S,
} as const;

/**
 * Parse and validate the signed session cookie. Returns null when absent/invalid.
 * Older cookie shapes are upgraded on read so nobody gets logged out by a deploy:
 * a bare user id (the very first format), then `{ ids, cur }` (the multi-account
 * format) — both resolve to their active account, with no profile chosen yet.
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
    return { accountId: value, profileId: null }; // legacy: a bare account id
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.accountId === "string")
    return {
      accountId: obj.accountId,
      profileId: typeof obj.profileId === "string" ? obj.profileId : null,
    };

  // Legacy: the multi-account cookie `{ ids: string[], cur: number }`.
  if (Array.isArray(obj.ids)) {
    const ids = obj.ids.filter((x): x is string => typeof x === "string");
    const cur = typeof obj.cur === "number" && obj.cur >= 0 && obj.cur < ids.length ? obj.cur : 0;
    const accountId = ids[cur];
    if (accountId) return { accountId, profileId: null };
  }
  return null;
}

/** Persist a session state. */
export function writeSession(reply: FastifyReply, state: SessionState): SessionState {
  reply.setCookie(COOKIE, JSON.stringify(state), cookieOpts);
  return state;
}

export function clearSession(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: "/" });
}

/** Sign in: replace whatever was on this device with this account (and profile). */
export function startSession(
  reply: FastifyReply,
  accountId: string,
  profileId: string | null,
): SessionState {
  return writeSession(reply, { accountId, profileId });
}
