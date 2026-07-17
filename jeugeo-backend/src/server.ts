import { fileURLToPath } from "node:url";
import fastifyCookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { config } from "./config.ts";
import { registerErrorHandler } from "./lib/http-error.ts";
import { getLogger } from "./lib/logger.ts";
import { apiRoutes } from "./routes/api.ts";

// Web process (Node runtime on Clever Cloud). Acts as the reverse proxy in
// production: serves the built frontend (the GéoQuizz SPA) and exposes the API
// under /api (health check at /api/health). In dev, Vite serves the frontend and
// proxies /api here.
//
// This module only *builds* the configured Fastify instance; the process
// lifecycle (listen, shutdown) lives in index.ts.

/** Builds and configures the Fastify app, without binding it to a port. */
export async function buildServer() {
  // Built frontend (Vite outDir). jeugeo-backend/src -> ../../jeugeo-frontend/dist.
  const distDir = fileURLToPath(new URL("../../jeugeo-frontend/dist", import.meta.url));

  // Fastify logs through the same scribe logger as the rest of the app.
  // trustProxy: on Clever Cloud the app sits behind the platform's edge, so the
  // socket address is always the proxy's. Trusting X-Forwarded-For makes `req.ip`
  // the real client.
  const app = Fastify({
    loggerInstance: getLogger("http"),
    disableRequestLogging: true,
    trustProxy: true,
  });

  // Zod schemas on routes drive validation (request) and serialization (response).
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Render every thrown error (routes, plugins, validation) as the uniform
  // { error, code } body. Set on the root instance so all children inherit it.
  registerErrorHandler(app);

  // Signs/verifies the session cookie set by the auth routes.
  await app.register(fastifyCookie, { secret: config.auth.sessionSecret });

  await app.register(apiRoutes, { prefix: "/api" });

  // Serves the built bundle; existing files (assets, index.html) are returned
  // directly, missing paths fall through to the not-found handler.
  await app.register(fastifyStatic, { root: distDir });

  // SPA fallback: unknown GET paths serve the app shell so client-side routing
  // survives a hard refresh. API misses stay JSON 404s.
  app.setNotFoundHandler((req, reply) => {
    if (req.method !== "GET" || req.url.startsWith("/api")) {
      return reply.code(404).send({ error: "Ressource introuvable.", code: "not_found" });
    }
    return reply.sendFile("index.html");
  });

  return app;
}
