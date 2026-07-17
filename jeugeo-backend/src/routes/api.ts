import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { getLogger } from "../lib/logger.ts";

const log = getLogger("api");

// API routes, mounted under /api. The ZodTypeProvider is set once here (via the
// FastifyPluginAsyncZod type) and inherited by every child plugin, so route
// modules get Zod-typed request/response without repeating withTypeProvider.
export const apiRoutes: FastifyPluginAsyncZod = async (app) => {
  const HealthResponse = z.object({ status: z.string() });
  app.get("/health", { schema: { response: { 200: HealthResponse } } }, async (_req, reply) => {
    // Liveness check polled by the platform (CC_HEALTH_CHECK_PATH=/api/health).
    log.debug("Health check");
    return reply.code(200).send({ status: "ok" });
  });
};
