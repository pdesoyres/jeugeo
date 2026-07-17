import type { FastifyReply, FastifyRequest } from "fastify";
import { ApiError } from "../lib/http-error.ts";

// Session handling via a signed cookie. It holds the set of accounts logged in on
// this device and which one is active, so a whole family can switch accounts
// without re-entering passwords (GitHub-style). Every listed account proved its
// password when it was added; switching only moves the active pointer. Signing/
// verification uses SESSION_SECRET (registered on @fastify/cookie in server.ts).

const MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days
const MAX_ACCOUNTS = 10; // cap the cookie size
// The session cookie is always Secure + `__Host-` prefixed: production is https,
// and dev is served over https by Vite (see vite.config.ts), so the browser always
// accepts it. The `__Host-` prefix locks the cookie to this exact host with Path=/
// and no Domain (the browser only honours it when Secure).
const SECURE = true;
const COOKIE = "__Host-session";

/** The accounts logged in on this device, and the index of the active one. */
export interface SessionState {
  ids: string[];
  cur: number;
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: SECURE,
  path: "/",
  signed: true,
  maxAge: MAX_AGE_S,
} as const;

/** Parse and validate the signed session cookie. Returns null when absent/invalid. */
export function readSession(req: FastifyRequest): SessionState | null {
  const raw = req.cookies[COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const value = unsigned.value;
  // Legacy cookies held a bare user id (a non-JSON string); migrate it on read.
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ids: [value], cur: 0 };
  }
  if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as SessionState).ids))
    return null;
  const ids = (parsed as SessionState).ids.filter((x): x is string => typeof x === "string");
  if (ids.length === 0) return null;
  let cur = (parsed as SessionState).cur;
  if (typeof cur !== "number" || cur < 0 || cur >= ids.length) cur = 0;
  return { ids, cur };
}

/** Persist a session state (clears the cookie when there are no accounts left). */
export function writeSession(reply: FastifyReply, state: SessionState): SessionState {
  if (state.ids.length === 0) {
    clearSession(reply);
    return { ids: [], cur: -1 };
  }
  const cur = state.cur >= 0 && state.cur < state.ids.length ? state.cur : 0;
  const next: SessionState = { ids: state.ids, cur };
  reply.setCookie(COOKIE, JSON.stringify(next), cookieOpts);
  return next;
}

export function clearSession(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: "/" });
}

/** The active user id from the signed session cookie, or null. */
export function sessionUserId(req: FastifyRequest): string | null {
  const state = readSession(req);
  return state ? (state.ids[state.cur] ?? null) : null;
}

/** Add (or refocus) an account on this device and make it the active one. */
export function addAccount(req: FastifyRequest, reply: FastifyReply, userId: string): SessionState {
  const state = readSession(req) ?? { ids: [], cur: -1 };
  const ids = state.ids.filter((id) => id !== userId); // dedup: re-login just refocuses
  ids.push(userId);
  if (ids.length > MAX_ACCOUNTS) ids.shift();
  return writeSession(reply, { ids, cur: ids.length - 1 });
}

/** Make the account at `index` the active one. */
export function switchAccount(
  req: FastifyRequest,
  reply: FastifyReply,
  index: number,
): SessionState {
  const state = readSession(req);
  if (!state || index < 0 || index >= state.ids.length)
    throw new ApiError(400, "no_such_account", "Ce compte n'est pas connecté sur cet appareil.");
  return writeSession(reply, { ids: state.ids, cur: index });
}

/** Remove the account at `index` from this device, keeping the active one stable. */
export function removeAccount(
  req: FastifyRequest,
  reply: FastifyReply,
  index: number,
): SessionState {
  const state = readSession(req);
  if (!state || index < 0 || index >= state.ids.length)
    throw new ApiError(400, "no_such_account", "Ce compte n'est pas connecté sur cet appareil.");
  const ids = state.ids.filter((_, i) => i !== index);
  let cur = state.cur;
  if (index < cur) cur -= 1;
  else if (index === cur) cur = 0;
  return writeSession(reply, { ids, cur });
}

/**
 * preHandler guard for protected routes: attaches `req.userId` or throws 401.
 * Add it once on an encapsulated plugin so every child route inherits it.
 */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  const userId = sessionUserId(req);
  if (!userId) throw new ApiError(401, "unauthorized", "Connexion requise.");
  req.userId = userId;
}

declare module "fastify" {
  interface FastifyRequest {
    /** Set by {@link requireAuth} on authenticated routes. */
    userId?: string;
  }
}
