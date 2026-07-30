import { fileURLToPath } from "node:url";
import fastifyCookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { config } from "./config.ts";
import { registerContentSecurityPolicy } from "./lib/csp.ts";
import { registerErrorHandler } from "./lib/http-error.ts";
import { getLogger } from "./lib/logger.ts";
import { apiRoutes, HEALTH_ROUTE } from "./routes/api.ts";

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

  // Where the API is mounted, said once: the not-found handler tells an API miss
  // from an SPA path by it, and the redirect below spares the health check by it.
  const API_PREFIX = "/api";
  const healthPath = `${API_PREFIX}${HEALTH_ROUTE}`;

  // Fastify logs through the same scribe logger as the rest of the app.
  //
  // trustProxy: on Clever Cloud the app sits behind the platform's edge, so the socket
  // address is always the proxy's and the caller is in X-Forwarded-For. What is trusted
  // is a **hop count** and never `true`: that header is a chain, and the chain *begins*
  // with what the client itself wrote. Trusting all of it makes `req.ip` the leftmost
  // entry — a value any caller can choose — and `req.ip` is the key every rate-limit
  // bucket counts an anonymous request against (lib/rate-limit.ts) as well as what a
  // session stores about a device (auth/session.ts). Counting hops instead stops the
  // walk at the last proxy we actually put in front of the app, so `req.ip` is the
  // address that proxy observed. `TRUST_PROXY_HOPS` is that count — 1 for the edge, 0
  // for a process with nothing in front of it, where the socket address is the only
  // truthful answer. Through Vite in dev the question doesn't arise (it proxies /api
  // here without adding the header at all); reaching the backend *directly* on
  // localhost:8080 with the default 1, on the other hand, still lets the caller pick
  // its own `req.ip`, which is what 0 is there for.
  const app = Fastify({
    loggerInstance: getLogger("http"),
    disableRequestLogging: true,
    trustProxy: config.http.trustProxyHops,
  });

  // Zod schemas on routes drive validation (request) and serialization (response).
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Render every thrown error (routes, plugins, validation) as the uniform
  // { error, code } body. Set on the root instance so all children inherit it.
  registerErrorHandler(app);

  // What the page may load, on every response we send. Set on the root instance
  // for the same reason as the handler above: it is a property of the app, not
  // of a route. See lib/csp.ts — in dev the document comes from Vite, so the
  // policy that governs the page is the one in the frontend's vite.config.ts.
  registerContentSecurityPolicy(app);

  // One app, one origin. The platform has no domain-level redirection for a Node
  // runtime, so the app is what carries the old names to the current one: every
  // host but `PUBLIC_BASE_URL`'s answers a 301 to the same path there. Which is
  // also why cookies, activation links and the OAuth redirect_uri only ever have
  // one origin to be issued for.
  //
  // The health check is never moved, whatever host it arrives under: the platform
  // reads it to decide whether this instance takes traffic at all, so a 301 in its
  // face fails the deployment outright — for the same reason it sits outside every
  // rate-limit bucket. Exempting the path is what works; exempting what arrives
  // without `x-forwarded-proto` does not, since the check carries that header too.
  const canonical = new URL(config.auth.publicBaseUrl);
  app.addHook("onRequest", async (req, reply) => {
    // The query string is not part of the path, and the probe is free to carry one.
    if (req.url.split("?", 1)[0] === healthPath) return;
    if (req.headers.host === canonical.host) return;
    return reply
      .header("cache-control", "no-store")
      .redirect(`${config.auth.publicBaseUrl}${req.url}`, 301);
  });

  // Signs/verifies the session cookie set by the auth routes.
  await app.register(fastifyCookie, { secret: config.auth.sessionSecret });

  await app.register(apiRoutes, { prefix: API_PREFIX });

  // Serves the built bundle; existing files (assets, index.html) are returned
  // directly, missing paths fall through to the not-found handler.
  await app.register(fastifyStatic, { root: distDir });

  // SPA fallback: unknown GET paths serve the app shell so client-side routing
  // survives a hard refresh. API misses stay JSON 404s.
  app.setNotFoundHandler((req, reply) => {
    if (req.method !== "GET" || req.url.startsWith(API_PREFIX)) {
      return reply.code(404).send({ error: "Ressource introuvable.", code: "not_found" });
    }
    return reply.sendFile("index.html");
  });

  return app;
}
