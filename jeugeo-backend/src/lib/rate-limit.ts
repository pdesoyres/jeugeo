import fastifyRateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config, type RateLimitBucket } from "../config.ts";
import { apiError, type ApiErrorCode } from "./http-error.ts";
import { getLogger, loggableUrl } from "./logger.ts";

// How much of the API one subject may ask for. Built on @fastify/rate-limit, which
// is used for what it is — a counter with a window and a store — rather than for its
// global mode: the buckets are declared route by route, because "sensitive" is a
// property of an endpoint and nothing else can tell.
//
// Four buckets, each a `max` over a `windowS` from the config (every one a knob —
// see config.ts), and each counted **per subject** rather than per route:
//
//   api         — the net under everything below /api. Only a script meets it.
//   credentials — a secret is checked, or a mailed link is spent. The brute-force
//                 ceiling: signing in, re-authenticating, changing the password, the
//                 OAuth round-trips, the activation / reset / deletion links.
//   mail        — a message goes out. Guards the relay's quota and somebody else's
//                 inbox, which is why {@link chargeMail} also counts per address.
//   account     — the account or its profiles change.
//
// **The subject is the account when one is signed in, and the IP address otherwise.**
// The account is the right key wherever there is one: it is what an attacker is after
// and what a mail lands on, it survives a change of network, and it does not make one
// household share a budget. The IP address is only the fallback for the public rungs,
// where there is nothing else to count against. `req.session` is what says which —
// resolved by the hook at the root of the API, which runs before any of these.
//
// A bucket is **shared by every route that opts into it**: one limiter, one store, so
// five ways of sending a mail cannot add up to five times the mail budget. That is
// also why the buckets are built once here rather than declared as `config.rateLimit`
// on each route, which would give every route a store of its own.
//
// Nothing here survives a restart, and nothing is shared between instances: the store
// is in-memory (LRU), so scaling the app horizontally divides every ceiling by the
// number of instances and a redeploy resets them. Both are acceptable for what these
// buckets defend — a mailbox and a password guess — and the fix, when it stops being,
// is the plugin's `redis` option and nothing else.
//
// What is *not* here: the ceilings that are part of a flow's meaning rather than of
// its traffic — one pending activation link per account, thirty minutes on a reset
// link. Those live with the flow, in auth/, and are enforced by the row itself.

const log = getLogger("rate-limit");

/** The buckets, from the widest to the tightest. Every one of them is in the config. */
const BUCKETS = ["api", "credentials", "mail", "account"] as const;

export type Bucket = (typeof BUCKETS)[number];

/** A route-level gate: throws the 429, or lets the request through. */
type Gate = (req: FastifyRequest, reply: FastifyReply) => Promise<void>;

/** What one bucket does: count a request against a subject, and say if it is over. */
type Limiter = ReturnType<FastifyInstance["createRateLimit"]>;

/**
 * Whose budget the request in hand is charged to, when it is not the obvious one.
 * Only {@link chargeMail} writes it, and only for the length of its own call: the
 * subject of a reset mail is the address typed into the form, which no hook could
 * have known.
 */
const subjects = new WeakMap<FastifyRequest, string>();

/**
 * The account signed in, or the address the request came from. Shared by every
 * bucket, so one subject means the same thing everywhere.
 */
function subjectOf(req: FastifyRequest): string {
  return subjects.get(req) ?? req.session?.accountId ?? req.ip;
}

// Filled by installRateLimit, which routes/api.ts calls before registering any route.
const limiters = new Map<Bucket, Limiter>();

function limiterFor(bucket: Bucket): Limiter {
  const limiter = limiters.get(bucket);
  // A route asking for a bucket that was never built is a wiring mistake, and one
  // that would otherwise read as "no limit at all" — the failure mode to avoid.
  if (!limiter) throw new Error(`The "${bucket}" rate-limit bucket has not been installed.`);
  return limiter;
}

/**
 * Register the plugin and build the buckets. Must run **before** the routes, since
 * `limited()` reads the bucket it names at registration time.
 *
 * `global: false`: nothing is limited by being registered, only by asking. The API
 * net is added here as a hook of its own, so it stacks with the route buckets instead
 * of replacing them — the plugin's own route hooks stop at the first one that runs.
 */
export async function installRateLimit(app: FastifyInstance): Promise<void> {
  await app.register(fastifyRateLimit, {
    global: false,
    keyGenerator: subjectOf,
    // The one switch: an allow list matching everybody is what the plugin checks
    // before touching a store, so every bucket lifts at once and none of them can be
    // bypassed any other way.
    allowList: () => !config.rateLimit.enabled,
  });

  for (const bucket of BUCKETS) {
    const { max, windowS }: RateLimitBucket = config.rateLimit[bucket];
    limiters.set(bucket, app.createRateLimit({ max, timeWindow: windowS * 1000 }));
  }

  app.addHook("onRequest", gate("api", "rate_limited"));
  log.debug({ ...config.rateLimit }, "Rate limiting installed");
}

/**
 * The gate of one bucket: counts the request, and refuses it once the window is full.
 *
 * `retry-after` carries the wait, in seconds, because that is the one thing a client
 * can act on; the body is the app's uniform error, so a 429 reads like every other
 * failure (the frontend's copy table is keyed by `code`).
 */
function gate(bucket: Bucket, code: ApiErrorCode): Gate {
  const limiter = limiterFor(bucket);
  return async (req, reply) => {
    // A route that declares itself {@link unlimited} is outside this bucket too, the
    // net included — which is the only way out there is.
    if (req.routeOptions.config?.rateLimit === false) return;
    const outcome = await limiter(req);
    if (outcome.isAllowed || !outcome.isExceeded) return;
    reply.header("retry-after", outcome.ttlInSeconds);
    // The only trace an abuse leaves. Deliberately not the subject: it may be an IP
    // address, and those are sealed where they are stored (auth/session-crypto.ts)
    // precisely so that holding the database says nothing about where anyone lives.
    // The path without its query, for the same kind of reason — see loggableUrl:
    // replaying a mailed link until it trips is exactly how one lands here.
    log.warn(
      { bucket, url: loggableUrl(req.url), account: req.session?.accountId ?? null },
      "Rate limit exceeded",
    );
    throw apiError(code, `Rate limit exceeded, retry in ${outcome.ttlInSeconds}s.`);
  };
}

/**
 * What a route declares to sit in a bucket: `app.post(url, { ...limited("mail"), … })`.
 *
 * `code` overrides the 429's code where the endpoint has a sentence of its own to say
 * (`verification_throttled` rather than a bare `rate_limited`) — the status and the
 * shape are the same either way, only the copy the visitor reads changes.
 *
 * It is an `onRequest` hook, so a refused request is refused before its body is
 * parsed, its session is read for anything or its handler is compiled into the path.
 */
export function limited(bucket: Bucket, code: ApiErrorCode = "rate_limited") {
  return { onRequest: gate(bucket, code) };
}

/**
 * What a route declares to sit outside every bucket, the API net included. Spelt with
 * the plugin's own vocabulary, so it reads the same as it would if the buckets were
 * declared its way.
 *
 * One route uses it, and the reason is worth the exception: the platform reads the
 * health check to decide whether this instance takes traffic at all, so a 429 there
 * would not slow an abuser down — it would take the app out of rotation.
 */
export const unlimited = { config: { rateLimit: false } } as const;

/**
 * Charge the mail bucket to something the handler alone knows — in practice the
 * address a password reset was asked for, which is the mailbox a link would land in
 * and therefore the thing worth protecting. Refuses out loud, past the ceiling.
 *
 * **Call it before deciding whether to send anything.** Counting attempts rather than
 * sends is what makes the 429 safe on a public form: it comes back for an address that
 * has an account here and for one that has none, exactly alike, so it says nothing the
 * silence around it is there to keep (see auth/password-reset.ts).
 */
export async function chargeMail(
  req: FastifyRequest,
  reply: FastifyReply,
  subject: string,
): Promise<void> {
  subjects.set(req, subject.trim().toLowerCase());
  try {
    await gate("mail", "rate_limited")(req, reply);
  } finally {
    subjects.delete(req);
  }
}
