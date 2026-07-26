import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth, requireProfile } from "../auth/guards.ts";
import { pingDb } from "../db/client.ts";
import { getLogger } from "../lib/logger.ts";
import { accountRoutes } from "./account.ts";
import { authRoutes } from "./auth.ts";
import { gameRoutes } from "./games.ts";
import { oauthRoutes } from "./oauth.ts";

const log = getLogger("api");

// API routes, mounted under /api. The ZodTypeProvider is set once here (via the
// FastifyPluginAsyncZod type) and inherited by every child plugin, so route
// modules get Zod-typed request/response without repeating withTypeProvider.
export const apiRoutes: FastifyPluginAsyncZod = async (app) => {
  const HealthResponse = z.object({ status: z.string(), db: z.enum(["up", "down"]) });
  app.get(
    "/health",
    { schema: { response: { 200: HealthResponse, 503: HealthResponse } } },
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

  // Authenticated context: an encapsulated child where the session guard runs on
  // every request, so no route repeats it. Account & profile management lives at
  // this level — an account must be able to claim an e-mail and pick a profile.
  await app.register(async (authenticated) => {
    authenticated.addHook("preHandler", requireAuth);
    await authenticated.register(accountRoutes);

    // Playing context: a nested child that additionally demands a claimed e-mail
    // and an actual profile, because game data hangs off the profile.
    await authenticated.register(async (playing) => {
      playing.addHook("preHandler", requireProfile);
      await playing.register(gameRoutes);
    });
  });
};
