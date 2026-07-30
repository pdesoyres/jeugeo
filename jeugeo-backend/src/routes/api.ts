import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth, requireProfile, requireVerified } from "../auth/guards.ts";
import { resolveSession } from "../auth/session.ts";
import { pingDb } from "../db/client.ts";
import { getLogger } from "../lib/logger.ts";
import { installRateLimit, unlimited } from "../lib/rate-limit.ts";
import { accountRoutes } from "./account.ts";
import { authRoutes } from "./auth.ts";
import { gameRoutes } from "./games.ts";
import { oauthRoutes } from "./oauth.ts";
import { profileRoutes } from "./profiles.ts";

const log = getLogger("api");

// The platform's readiness probe, named here rather than spelled out twice: the
// canonical-host redirect in server.ts has to let it through, and a path the two
// files each held their own copy of is a path they could disagree about.
export const HEALTH_ROUTE = "/health";

// API routes, mounted under /api. The ZodTypeProvider is set once here (via the
// FastifyPluginAsyncZod type) and inherited by every child plugin, so route
// modules get Zod-typed request/response without repeating withTypeProvider.
export const apiRoutes: FastifyPluginAsyncZod = async (app) => {
  // The session is a row now, not a cookie one can re-read for free, so it is
  // resolved once here — above the ladder, because the public rung reads it too (the
  // session probe, the OAuth callbacks) — and everything below goes through
  // `req.session`. It never throws: whether a route minds is the guards' business.
  app.addHook("onRequest", resolveSession);

  // How much one subject may ask for. Installed here, after the session and before
  // every route, because that is the order the buckets need: a request is counted
  // against the account when there is one (see lib/rate-limit.ts), and the routes
  // below name their bucket as they are declared.
  await installRateLimit(app);

  const HealthResponse = z.object({ status: z.string(), db: z.enum(["up", "down"]) });
  app.get(
    HEALTH_ROUTE,
    // The one route outside every bucket: the platform reads it to decide whether this
    // instance takes traffic, so a 429 here would take the app out of rotation rather
    // than slow anybody down.
    { ...unlimited, schema: { response: { 200: HealthResponse, 503: HealthResponse } } },
    async (_req, reply) => {
      // Readiness check: report database connectivity and fail (503) when it's
      // down, so the platform routes around this instance until it recovers.
      const up = await pingDb();
      const db = up ? "up" : "down";
      log.debug({ db }, "Health check");
      return reply.code(up ? 200 : 503).send({ status: up ? "ok" : "degraded", db });
    },
  );

  // Public authentication routes (register / login / logout / session probe), plus
  // the OAuth round-trips — public too: signing in through Google or GitHub is how
  // a session begins, and the callback of a `link` flow checks the session itself.
  await app.register(authRoutes);
  await app.register(oauthRoutes);

  // The rest is the sign-in ladder, one encapsulated child per rung: the guard is
  // added once and every route below inherits it, so no handler repeats it and no
  // route can be added at the wrong depth by accident. Each guard assumes the one
  // outside it has run (see auth/guards.ts).
  //
  //   authenticated — a session. Settling the e-mail, the sign-in methods, leaving:
  //                   what an account must be able to do before proving anything.
  //     verified    — an address somebody proved to read. The profiles live here:
  //                   their names are base-wide identities on the leaderboard.
  //       playing   — a profile actually playing, because game data hangs off it.
  await app.register(async (authenticated) => {
    authenticated.addHook("preHandler", requireAuth);
    await authenticated.register(accountRoutes);

    await authenticated.register(async (verified) => {
      verified.addHook("preHandler", requireVerified);
      await verified.register(profileRoutes);

      await verified.register(async (playing) => {
        playing.addHook("preHandler", requireProfile);
        await playing.register(gameRoutes);
      });
    });
  });
};
