import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.ts";
import type { IdpProvider } from "./methods.ts";
import { COOKIE_PREFIX } from "./session.ts";

// The state we need to carry across a round-trip to an identity provider: what the
// user was trying to do, which account it was for, and where to land afterwards.
//
// It travels in a short-lived signed cookie of our own rather than inside the OAuth
// `state` parameter: @fastify/oauth2 owns the generation and verification of that
// parameter, and piggybacking on it would mean reimplementing its CSRF protection.

const COOKIE = `${COOKIE_PREFIX}oauth-flow`;
/** Long enough to read a consent screen, short enough to be a non-issue if leaked. */
const MAX_AGE_S = 600;

/** Current time in epoch seconds, the unit `exp` is stored in — it rides in a cookie. */
function nowS(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Why we are sending someone to a provider:
 *  - `login`  — sign in, or create an account if this identity is unknown.
 *  - `link`   — attach this identity to the account already signed in.
 *  - `reauth` — prove you still own an identity already linked, to reopen the
 *               step-up window.
 */
export type FlowIntent = "login" | "link" | "reauth";

/** Kept short: this rides in a cookie on every hop of the flow. */
export interface FlowState {
  /** provider */
  p: IdpProvider;
  /** intent */
  i: FlowIntent;
  /** accountId the flow is for (link / reauth only) */
  a?: string;
  /** next: where to land afterwards, already validated by safeNext */
  n: string;
  /** expiry, epoch seconds — we don't trust the browser to honour maxAge */
  exp: number;
}

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax", // the callback is a top-level cross-site GET; "strict" drops it
  secure: config.auth.cookieSecure,
  path: "/",
  signed: true,
  maxAge: MAX_AGE_S,
} as const;

/** First path segments the app is willing to send a browser back to. */
const NEXT_ALLOWLIST = new Set([
  "",
  "account",
  "profiles",
  "options",
  "login",
  "stats",
  "leaderboard",
]);

/**
 * Sanitise a return path. Everything a callback redirects to goes through here, so
 * an attacker-supplied host can never end up in a `Location`: only a same-origin
 * absolute path survives, and only one whose first segment is a screen we know.
 *
 * Rejects protocol-relative URLs (`//evil.example`), backslashes (which some
 * browsers normalise to `/`), and userinfo (`/@evil.example`).
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (raw.length === 0 || raw.length > 128) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw.includes("\\") || raw.includes("@")) return "/";
  const first = raw.slice(1).split(/[/?#]/, 1)[0] ?? "";
  return NEXT_ALLOWLIST.has(first) ? raw : "/";
}

export function setFlowCookie(reply: FastifyReply, flow: Omit<FlowState, "exp">): void {
  const state: FlowState = { ...flow, exp: nowS() + MAX_AGE_S };
  reply.setCookie(COOKIE, JSON.stringify(state), cookieOpts);
}

/**
 * Read the flow cookie *and always clear it*: a flow is single-use, so even a
 * failed callback must not leave a replayable one behind. Returns null when it is
 * absent, tampered with, expired, or about another provider.
 */
export function takeFlowCookie(
  req: FastifyRequest,
  reply: FastifyReply,
  provider: IdpProvider,
): FlowState | null {
  const raw = req.cookies[COOKIE];
  reply.clearCookie(COOKIE, { path: "/", secure: config.auth.cookieSecure });
  if (!raw) return null;

  const unsigned = req.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(unsigned.value);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const flow = parsed as Partial<FlowState>;
  if (flow.p !== provider) return null;
  if (flow.i !== "login" && flow.i !== "link" && flow.i !== "reauth") return null;
  if (typeof flow.exp !== "number" || flow.exp < nowS()) return null;

  return { p: flow.p, i: flow.i, a: flow.a, n: safeNext(flow.n), exp: flow.exp };
}
