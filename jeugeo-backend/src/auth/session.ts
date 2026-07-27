import { createHash, createHmac, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { findAccountById } from "../accounts/accounts-repository.ts";
import { findProfileForAccount } from "../profiles/profiles-repository.ts";
import { config } from "../config.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { seal } from "./session-crypto.ts";
import {
  adoptSession,
  createSession,
  deleteSession,
  findSessionByHash,
  setSessionAuthAt,
  setSessionProfileId,
  touchSession,
} from "./sessions-repository.ts";

// Session handling. The cookie holds a *reference* — a random token naming a row in
// `sessions` — and nothing else: which account is signed in on this device, which of
// its profiles is playing and when that account last proved who it is are all held
// server-side. That is what makes a session revocable, which a self-contained cookie
// never was: deleting the row ends it wherever the device is (see
// auth/sessions-repository.ts).
//
// The cookie stays *signed* all the same, so a token that never came from us is
// rejected without a database round-trip.
//
// The session is resolved once per request by {@link resolveSession}, registered as
// an onRequest hook at the root of the API (routes/api.ts), and everything below —
// the guards included — reads `req.session`. Resolving it per call, as reading a
// cookie used to allow, would now be a query per read.

const log = getLogger("session");

const MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days
/**
 * How often a session in use is slid forward. Every request would be a write per
 * request for a value nothing reads to the second; an hour keeps a session alive
 * under daily use and still lets one lie down and expire.
 */
const TOUCH_INTERVAL_S = 60 * 60;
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
 * The session open on this device: the account signed in, the profile currently
 * playing — one account at a time, several profiles inside it (family style) — and
 * `authAt`, when that account last authenticated. Sensitive operations demand a
 * recent `authAt` — see {@link requireFreshAuth}.
 */
export interface SessionState {
  /** The row in `sessions`. Never leaves the server: the cookie carries the token. */
  id: string;
  accountId: string;
  profileId: string | null;
  authAt: Date;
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
 * The digest a token is stored and looked up by — same treatment as the activation
 * and reset links (see auth/email-verification.ts), for the same reason: what it
 * compares is already the digest of 256 random bits, so a plain index equality has
 * no low-entropy secret for a timing oracle to walk towards.
 */
function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function setCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(COOKIE, token, cookieOpts);
}

function clearCookie(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: "/", secure: SECURE });
}

function stateOf(row: { id: string; accountId: string; profileId: string | null; authAt: Date }) {
  return {
    id: row.id,
    accountId: row.accountId,
    profileId: row.profileId,
    authAt: row.authAt,
  } satisfies SessionState;
}

/**
 * Resolve the session this request carries onto `req.session`, once, before anything
 * else runs. Registered as an onRequest hook at the root of the API.
 *
 * Never throws: an absent, forged, unknown or expired cookie all read as "nobody is
 * signed in", and it is {@link requireAuth} that decides whether a given route minds.
 */
export async function resolveSession(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  req.session = await readCookie(req, reply);
}

async function readCookie(req: FastifyRequest, reply: FastifyReply): Promise<SessionState | null> {
  const raw = req.cookies[COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const value = unsigned.value;

  const legacy = readLegacyCookie(value);
  if (legacy) return adoptLegacy(req, reply, value, legacy);

  const row = await findSessionByHash(digest(value));
  // A token we never issued, or one whose session has been revoked (a password taken
  // back, an account deleted). Both mean the same to this device: signed out.
  if (!row) {
    clearCookie(reply);
    return null;
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    await deleteSession(row.id);
    clearCookie(reply);
    return null;
  }

  // Still in use, so still alive — the browser's copy slides with the row's, or the
  // cookie would die a month after the sign-in whatever happened since.
  if (row.lastSeenAt.getTime() < Date.now() - TOUCH_INTERVAL_S * 1000) {
    await touchSession(row.id, expiry());
    setCookie(reply, value);
  }
  return stateOf(row);
}

function expiry(): Date {
  return new Date(Date.now() + MAX_AGE_S * 1000);
}

/**
 * Who is opening this session, as it will be stored: sealed, because an IP address
 * and a user agent are the one thing here that says something about a person (see
 * auth/session-crypto.ts). `req.ip` is the address the proxy in front of us observed
 * — server.ts reads X-Forwarded-For a counted number of hops deep and never the whole
 * chain, or this line would store whatever the caller cared to write — and the agent
 * is capped, since it is a header and headers are whatever the sender says they are.
 */
function fingerprint(req: FastifyRequest): { ip: string | null; userAgent: string | null } {
  return { ip: seal(req.ip), userAgent: seal(req.headers["user-agent"]?.slice(0, 300)) };
}

/** Sign in: open a session on this device for this account (and profile). */
export async function startSession(
  req: FastifyRequest,
  reply: FastifyReply,
  accountId: string,
  profileId: string | null,
): Promise<SessionState> {
  // base64url so nothing in it needs escaping, and 32 bytes because the token *is*
  // the credential — the same bargain as the links that go out by mail.
  const token = randomBytes(32).toString("base64url");
  const row = await createSession({
    accountId,
    profileId,
    tokenHash: digest(token),
    // Signing in *is* an authentication, so the freshness window starts now.
    authAt: new Date(),
    expiresAt: expiry(),
    ...fingerprint(req),
  });
  setCookie(reply, token);
  req.session = stateOf(row);
  return req.session;
}

/** Sign out this device: the session is ended, not merely forgotten by the browser. */
export async function clearSession(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (req.session) await deleteSession(req.session.id);
  req.session = null;
  clearCookie(reply);
}

/**
 * Record that the account just proved who it is again (a password re-entry, or a
 * round-trip through an already linked IdP), which reopens the freshness window.
 */
export async function touchAuth(req: FastifyRequest): Promise<void> {
  if (!req.session) return;
  const authAt = new Date();
  await setSessionAuthAt(req.session.id, authAt);
  req.session = { ...req.session, authAt };
}

/**
 * Switch the profile playing on this device. Not an authentication, so `authAt` is
 * untouched — which used to be a rule every caller had to remember, and is now
 * simply what this function does.
 */
export async function setSessionProfile(
  req: FastifyRequest,
  profileId: string | null,
): Promise<SessionState | null> {
  if (!req.session) return null;
  await setSessionProfileId(req.session.id, profileId);
  req.session = { ...req.session, profileId };
  return req.session;
}

/** Whether this session authenticated recently enough for a sensitive operation. */
export function isFreshAuth(req: FastifyRequest): boolean {
  if (!req.session) return false;
  return Date.now() - req.session.authAt.getTime() <= config.auth.reauthMaxAgeS * 1000;
}

/**
 * Demand a recent authentication. Called inside the handlers that need it rather
 * than as a blanket preHandler: most of the account routes (picking a profile,
 * renaming one) are not sensitive, and gating them all would turn a family app into
 * a chore.
 */
export function requireFreshAuth(req: FastifyRequest): void {
  if (!isFreshAuth(req)) throw apiError("reauth_required");
}

// --- The cookies from before this existed --------------------------------------
// Everyone in production is holding a self-contained cookie the day this deploys, so
// those are *adopted* rather than refused: read once, turned into a real session, and
// replaced by a token. Nobody is signed out by the deploy — the accounts that still owe
// us an e-mail included, since the screen that claims one sits behind requireAuth.
//
// What adoption is not is an authentication: `at` is carried over exactly as the cookie
// held it (0 in the older shapes, hence never fresh), and claiming an address demands a
// step-up like every other sensitive operation. So a legacy account still proves it owns
// itself — with its password, or an IdP it links — before that address becomes its key.
// Holding the cookie is not that proof, which is the whole point of it being one.
//
// The window has a date rather than a memo, and DEADLINE is deliberately twice what
// it needs to be: nothing writes a legacy cookie any more, so every one of them dies
// of its own 30-day maxAge within a month of the deploy. Any cookie still presented
// after that is one a browser could not have had.
//
// What this concedes, and only until then: a legacy cookie in the wrong hands stays
// as unrevocable as it is today — re-presenting it adopts it again, even after a
// password reset ended every session. Which is exactly the status quo it replaces,
// and exactly what removing this section ends.

/** After this instant a legacy cookie is refused, and the block below can go. */
const DEADLINE = Date.parse("2026-09-30T00:00:00Z");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LegacyCookie {
  accountId: string;
  profileId: string | null;
  /** When the account last authenticated, epoch seconds — 0 in the older shapes. */
  at: number;
}

/**
 * The three shapes a cookie could have before this one: `{ accountId, profileId, at }`,
 * the multi-account `{ ids, cur }`, and a bare account id (the very first). A token
 * is none of them — it is base64url, so it can neither start with `{` nor look like a
 * uuid — which is what tells the two eras apart with no flag to carry.
 *
 * A cookie without `at` reads as "authenticated long ago": nobody is signed out by
 * the deploy, and the first sensitive operation asks to confirm. Fail-safe rather
 * than fail-open.
 */
function readLegacyCookie(value: string): LegacyCookie | null {
  if (Date.now() > DEADLINE) return null;
  if (UUID.test(value)) return { accountId: value, profileId: null, at: 0 };
  if (!value.startsWith("{")) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (typeof obj.accountId === "string")
    return {
      accountId: obj.accountId,
      profileId: typeof obj.profileId === "string" ? obj.profileId : null,
      at: typeof obj.at === "number" ? obj.at : 0,
    };

  if (Array.isArray(obj.ids)) {
    const ids = obj.ids.filter((x): x is string => typeof x === "string");
    const cur = typeof obj.cur === "number" && obj.cur >= 0 && obj.cur < ids.length ? obj.cur : 0;
    const accountId = ids[cur];
    if (accountId) return { accountId, profileId: null, at: 0 };
  }
  return null;
}

/**
 * Turn a legacy cookie into a real session, carrying over everything it held: the
 * account, the profile playing, and `at` — so a step-up window that was open stays
 * open, and one that had lapsed stays lapsed.
 *
 * The token is derived from the cookie (HMAC under SESSION_SECRET) instead of drawn
 * at random, so the handful of requests a browser fires at once all land on one row
 * rather than each opening a session. It is no more guessable for it: without the
 * secret, the cookie says nothing about the token it maps to.
 */
async function adoptLegacy(
  req: FastifyRequest,
  reply: FastifyReply,
  raw: string,
  legacy: LegacyCookie,
): Promise<SessionState | null> {
  // Both are checked rather than trusted: the cookie outlived whatever it named, and
  // the insert below would otherwise die on a foreign key.
  const account = await findAccountById(legacy.accountId);
  if (!account) {
    clearCookie(reply);
    return null;
  }
  const profile = legacy.profileId
    ? await findProfileForAccount(legacy.profileId, account.id)
    : undefined;

  const token = createHmac("sha256", config.auth.sessionSecret).update(raw).digest("base64url");
  const row = await adoptSession({
    accountId: account.id,
    profileId: profile?.id ?? null,
    tokenHash: digest(token),
    authAt: new Date(legacy.at * 1000),
    expiresAt: expiry(),
    // The device presenting the cookie, not the one that first signed in — that one
    // was never recorded, and this is the closest true thing there is.
    ...fingerprint(req),
  });
  if (!row) {
    clearCookie(reply);
    return null;
  }

  setCookie(reply, token);
  log.info({ account: account.id }, "Legacy session cookie adopted");
  return stateOf(row);
}

declare module "fastify" {
  interface FastifyRequest {
    /**
     * The session this request carries, resolved once by {@link resolveSession}.
     * Null when nobody is signed in; undefined only outside the API, where the hook
     * never ran.
     */
    session?: SessionState | null;
  }
}
