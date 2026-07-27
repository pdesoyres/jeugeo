import type {
  FastifyBaseLogger,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from "fastify";

// What the page is allowed to load, said once. A Content-Security-Policy is a
// list of the origins this app actually talks to, and a refusal of everything
// else: the value of it is entirely in what is *missing*, so it is written as a
// deny-all (`default-src 'none'`) with one line added per thing the frontend
// really does. Any directive not named below falls back to that 'none' —
// media, workers, manifests, frames and objects are all refused without a word.
//
// The third-party origins are the frontend's, and this is the second place they
// are written: the fonts come from `src/index.html`, the map data, the flags and
// the rest from `src/game/core/constants.ts`. Adding a host there without adding
// it here is a request the browser cancels, so the console says so loudly.
//
// **This header only covers what the backend serves**, which in production is
// the whole app and in dev is nothing but `/api` — Vite serves the document
// there, so the policy the browser enforces on the page is the one in
// `jeugeo-frontend/vite.config.ts`, and it is necessarily looser (see it).
//
// What each line is for:
//
//   script-src 'self'       Vite emits a single `<script type="module" src=…>`;
//                           nothing in the app is inline, so no nonce is needed
//                           and none is granted. This is the directive that
//                           matters — the rest is depth.
//   style-src               our own bundled CSS, plus the Google Fonts
//                           stylesheet the document links.
//   style-src-attr          `style="…"` attributes, which are a separate
//                           directive and the only inline thing allowed here:
//                           <gq-stats> draws its bars by height and index.html
//                           hides the map's <svg> that way. Note this does *not*
//                           permit a `<style>` element or a stylesheet built by
//                           script; the components' own CSS crosses that line by
//                           being constructed stylesheets (`adoptedStyleSheets`),
//                           which CSP does not police.
//   font-src                where the Google Fonts CSS then fetches the files.
//                           We ship no font of our own, hence no 'self'.
//   img-src                 our logos and the flag pictures <gq-play> shows.
//   connect-src             our own /api, and the GeoJSON the game fetches.
//   form-action 'self'      nothing here posts a form anywhere; every submit is
//                           a fetch. It stops an injected form from exfiltrating
//                           a field to another origin.
//   base-uri 'none'         no <base> at all, so no injected one can re-point
//                           every relative URL on the page.
//   frame-ancestors 'none'  nobody frames this app — the clickjacking answer,
//                           and the modern spelling of X-Frame-Options.
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "style-src-attr 'unsafe-inline'",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' https://flagcdn.com",
  "connect-src 'self' https://raw.githubusercontent.com",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Sends the policy on every response, the API's JSON included. A document is
 * what it protects, but a policy costs nothing on an answer that renders
 * nothing — and it is one hook rather than a rule about which routes get it.
 */
export function registerContentSecurityPolicy<Logger extends FastifyBaseLogger>(
  app: FastifyInstance<
    RawServerDefault,
    RawRequestDefaultExpression,
    RawReplyDefaultExpression,
    Logger
  >,
): void {
  app.addHook("onSend", async (_req, reply) => {
    reply.header("content-security-policy", POLICY);
  });
}
