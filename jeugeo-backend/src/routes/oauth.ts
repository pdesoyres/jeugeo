import { createHash } from "node:crypto";
import oauth2 from "@fastify/oauth2";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createAccountWithIdentity,
  findAccountByEmail,
  findAccountById,
  linkIdentityAndClaimEmail,
} from "../accounts/accounts-repository.ts";
import { type FlowState, safeNext, setFlowCookie, takeFlowCookie } from "../auth/oauth-flow.ts";
import { type IdpProfile, PROVIDERS } from "../auth/oauth-profiles.ts";
import { type IdpProvider, IDP_PROVIDERS, reconcileMethod } from "../auth/methods.ts";
import { findMethod, insertMethod } from "../auth/methods-repository.ts";
import { soleProfileId } from "../auth/session-payload.ts";
import { COOKIE_PREFIX, isFreshAuth, startSession, touchAuth } from "../auth/session.ts";
import { config } from "../config.ts";
import { apiError, ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { limited } from "../lib/rate-limit.ts";
import { signupConflict } from "./auth.ts";

// Signing in through Google or GitHub. This module both registers the
// @fastify/oauth2 instances and declares the routes that use them: the plugin
// decorates the instance it is registered on, so keeping the two together avoids
// any cross-scope plumbing.
//
// Both routes are plain top-level navigations, not fetches. Everything they answer
// is therefore a redirect to a screen of the SPA, with the outcome in the query
// string (`?authError=<code>` / `?linked=<provider>`) — the frontend's
// core/errors.ts holds the matching copy.

const log = getLogger("oauth");

const StartQuery = z.object({
  intent: z.enum(["login", "link", "reauth"]).default("login"),
  /** Where to land afterwards. Sanitised by safeNext — never trusted as given. */
  next: z.string().optional(),
});

/** A subject is an identifier at the provider: only a short digest reaches the logs. */
function digest(subject: string): string {
  return createHash("sha256").update(subject).digest("hex").slice(0, 8);
}

/** Add an outcome to a return path that may already carry a query string. */
function withParam(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/**
 * Where to send the browser when a flow fails.
 *
 * A login error lands on `/login` and never on the flow's `next` (which is `/` for
 * a login, where nothing reads the query string). A link or reauth error goes back
 * where it started — `/account`, but also `/account/email` for a legacy account
 * finishing its migration, which would lose the message if sent to `/account`.
 * With no flow cookie left we no longer know the intent, so we go by whether
 * anyone is signed in.
 */
function errorTarget(req: FastifyRequest, flow: FlowState | null, code: string): string {
  if (flow && flow.i !== "login") return withParam(flow.n, "authError", code);
  if (flow || !req.session) return `/login?authError=${code}`;
  return `/account?authError=${code}`;
}

/** Every answer of these routes is a redirect, and none of them may be cached. */
function redirect(reply: FastifyReply, target: string) {
  return reply.header("cache-control", "no-store").redirect(target, 302);
}

export const oauthRoutes: FastifyPluginAsyncZod = async (app) => {
  for (const provider of IDP_PROVIDERS) {
    const descriptor = PROVIDERS[provider];
    const creds = config.auth[provider];
    // Literal paths, one pair per provider — the console entries, character for
    // character:
    //   /api/auth/oauth/google/start   /api/auth/oauth/google/callback
    //   /api/auth/oauth/github/start   /api/auth/oauth/github/callback
    const base = `/auth/oauth/${provider}`;

    // A provider with no credentials gets no plugin instance, and its two routes
    // then answer 404 provider_disabled rather than vanishing — a missing route
    // would be a puzzle to debug. Not awaited on purpose: the decorator is read per
    // request, by which time the plugin has long been loaded.
    if (creds)
      void app.register(oauth2, {
        name: descriptor.decorator,
        credentials: {
          client: { id: creds.id, secret: creds.secret },
          auth: descriptor.auth,
        },
        // Must match the provider console character for character, which is why it is
        // built from PUBLIC_BASE_URL rather than derived from the Host header (which
        // a client can spoof). Every *other* redirection below is a relative path.
        callbackUri: `${config.auth.publicBaseUrl}/api/auth/oauth/${provider}/callback`,
        scope: descriptor.scope,
        pkce: descriptor.pkce,
        callbackUriParams: descriptor.callbackUriParams,
        // The plugin's own defaults are only { httpOnly, sameSite } — no path and no
        // secure — so a `__Host-` name would be rejected in silence. Hence spelling
        // the options out. sameSite must stay "lax": the callback is a top-level
        // cross-site GET, and "strict" would drop every cookie on it.
        cookie: {
          path: "/",
          secure: config.auth.cookieSecure,
          httpOnly: true,
          sameSite: "lax",
          maxAge: 600,
        },
        // Per-provider names, so one instance never clears the other's cookies.
        redirectStateCookieName: stateCookie(provider),
        verifierCookieName: `${COOKIE_PREFIX}oauth-verifier-${provider}`,
      });

    /** The plugin instance, or a 404 when this provider isn't configured. */
    function namespace() {
      const ns = app[descriptor.decorator];
      if (!ns)
        throw apiError(
          "provider_disabled",
          `Signing in through ${descriptor.label} is not configured on this server.`,
        );
      return ns;
    }

    // Leaving for the provider. We own this route rather than using the plugin's
    // startRedirectPath, because the intent cookie has to be set first.
    //
    // Both halves of the round-trip sit in the credentials bucket: this is a way of
    // signing in, and every attempt costs the provider a token exchange and us a
    // profile fetch. It takes two requests, so the ceiling is half of what it reads —
    // still several times what anyone gets through a consent screen in a minute.
    app.get(
      `${base}/start`,
      { ...limited("credentials"), schema: { querystring: StartQuery } },
      async (req, reply) => {
        const ns = namespace();
        const { intent } = req.query;
        const next = safeNext(req.query.next);

        if (intent === "link" || intent === "reauth") {
          const session = req.session;
          if (!session) return redirect(reply, "/login?authError=session_changed");
          // Linking is a sensitive operation, and a navigation: the frontend can't
          // intercept a 403, so the freshness check has to happen here and hand over
          // to the confirmation screen, which resumes the flow afterwards.
          if (intent === "link" && !isFreshAuth(req))
            return redirect(
              reply,
              `/account/confirm?next=${encodeURIComponent(next)}&pending=link%3A${provider}`,
            );
          setFlowCookie(reply, { p: provider, i: intent, a: session.accountId, n: next });
        } else {
          setFlowCookie(reply, { p: provider, i: "login", n: next });
        }

        // Returns the URI and sets the state (and PKCE verifier) cookies on `reply`.
        const uri = await ns.generateAuthorizationUri(req, reply);
        return redirect(reply, uri);
      },
    );

    // Coming back from the provider. The order below matters: the flow cookie is
    // consumed first (so no failure can leave a replayable one behind), and the
    // identity is only ever resolved by (provider, subject).
    app.get(
      `${base}/callback`,
      {
        ...limited("credentials"),
        schema: {
          querystring: z
            .object({ code: z.string().optional(), error: z.string().optional() })
            .loose(),
        },
      },
      async (req, reply) => {
        const ns = namespace();
        const flow = takeFlowCookie(req, reply, provider);
        // The plugin clears its PKCE verifier cookie but never its state cookie, and
        // both are single-use. Doing it here rather than after the token exchange
        // covers every failure path too — the state check reads `req.cookies`, which
        // a Set-Cookie on the reply doesn't disturb.
        reply.clearCookie(stateCookie(provider), {
          path: "/",
          secure: config.auth.cookieSecure,
        });

        const fail = (code: string) => {
          log.info({ provider, intent: flow?.i ?? null, code }, "OAuth flow failed");
          return redirect(reply, errorTarget(req, flow, code));
        };

        if (!flow) return fail("oauth_flow_expired");
        // The user declined on the consent screen (or the provider refused).
        if (req.query.error) return fail("oauth_denied");

        let accessToken: string;
        try {
          const token = await ns.getAccessTokenFromAuthorizationCodeFlow(req, reply);
          accessToken = token.token.access_token;
        } catch (err: unknown) {
          // The plugin throws a plain Error("Invalid state") with no statusCode.
          const badState = err instanceof Error && err.message === "Invalid state";
          return fail(badState ? "oauth_bad_state" : "oauth_failed");
        }

        let profile: IdpProfile;
        try {
          profile = await descriptor.fetchProfile(accessToken);
        } catch (err: unknown) {
          log.warn({ err, provider }, "Could not read the provider profile");
          return fail("oauth_profile_failed");
        }

        // A verified e-mail is required because it becomes (or matches) the
        // account's key. Its own code: `email_required` already means something
        // entirely different (the legacy-account guard).
        if (!profile.email) return fail("idp_email_missing");

        const method = await findMethod(provider, profile.subject);
        if (method) await reconcileMethod(method, profile);

        if (flow.i === "login") {
          if (method) {
            await startSession(req, reply, method.accountId, await soleProfileId(method.accountId));
            log.info({ provider, subject: digest(profile.subject) }, "Signed in through an IdP");
            return redirect(reply, flow.n);
          }

          // Unknown identity: this is a sign-up. One e-mail belongs to one account,
          // so an address already in use is a flat refusal — no merge, no duplicate.
          // Saying so is not a leak: the person just proved to the provider that
          // they control that address.
          if (await findAccountByEmail(profile.email)) return fail("email_taken");

          try {
            const account = await createAccountWithIdentity(profile.email, {
              provider,
              subject: profile.subject,
              label: profile.label,
            });
            await startSession(req, reply, account.id, null);
            log.info(
              { provider, subject: digest(profile.subject) },
              "Account created through an IdP",
            );
          } catch (err: unknown) {
            // Lost a race against a concurrent sign-up: the unique indexes decide.
            const mapped = signupConflict(err);
            if (mapped instanceof ApiError) return fail(mapped.code);
            throw err;
          }
          // No profile yet, and the profile screen is where one is created.
          return redirect(reply, "/profiles");
        }

        // Both remaining intents act on the account the flow was started for, and
        // only that one: someone may have signed out, or signed in as someone else,
        // in another tab while the consent screen was open.
        const session = req.session;
        if (!session || session.accountId !== flow.a) return fail("session_changed");

        if (flow.i === "reauth") {
          // Prove you still own an identity *already* linked to this account. It
          // creates nothing, links nothing and claims nothing.
          if (!method || method.accountId !== session.accountId) return fail("wrong_identity");
          await touchAuth(req);
          log.info({ provider, account: session.accountId }, "Re-authenticated through an IdP");
          return redirect(reply, flow.n);
        }

        // flow.i === "link": attach this identity to the signed-in account.
        // Belt and braces — /start already refused a stale session, and the flow
        // cookie's 10 minutes are shorter than the freshness window, so this can't
        // fire spuriously.
        if (!isFreshAuth(req)) return fail("reauth_required");

        if (method) {
          // Already linked here: harmless, so say so and move on. Linked elsewhere:
          // an identity belongs to one account and is never moved or merged.
          if (method.accountId === session.accountId)
            return redirect(reply, withParam(flow.n, "linked", "already"));
          return fail("identity_taken");
        }

        const account = await findAccountById(session.accountId);
        if (!account) return fail("session_changed");

        try {
          if (account.emailVerifiedAt) {
            // The IdP's address may well differ from the account's, and that is
            // fine: `accounts.email` is the account's key and this never touches it.
            await insertMethod({
              accountId: account.id,
              provider,
              subject: profile.subject,
              email: profile.email,
              label: profile.label,
              lastUsedAt: new Date(),
            });
          } else {
            // An account whose address isn't proved — a legacy one with none at all,
            // or one still waiting on its activation link. Either way nothing has
            // vouched for what it holds, so the provider's verified address takes
            // over and settles it: one click instead of a mailbox round-trip.
            // Refused only if that address is *someone else's* key.
            const owner = await findAccountByEmail(profile.email);
            if (owner && owner.id !== account.id) return fail("email_taken");
            await linkIdentityAndClaimEmail(account.id, profile.email, {
              provider,
              subject: profile.subject,
              label: profile.label,
            });
          }
        } catch (err: unknown) {
          const mapped = signupConflict(err);
          if (mapped instanceof ApiError) return fail(mapped.code);
          throw err;
        }

        log.info({ provider, account: account.id }, "Auth method linked");
        // Deliberately no touchAuth: the step-up window must be opened by a method
        // already on the account, and /start had already gated this operation.
        return redirect(reply, withParam(flow.n, "linked", provider));
      },
    );
  }
};

/** Name of the plugin's own CSRF state cookie, per provider. */
function stateCookie(provider: IdpProvider): string {
  return `${COOKIE_PREFIX}oauth-state-${provider}`;
}
