import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  deleteAccount,
  findAccountById,
  setPendingEmail,
} from "../accounts/accounts-repository.ts";
import { RESEND_COOLDOWN_S, resendCooldown, sendVerification } from "../auth/email-verification.ts";
import {
  AUTH_PROVIDERS,
  type AuthMethodsPayload,
  AuthMethodsResponseSchema,
  enabledProviders,
  listAuthMethods,
  removeAuthMethod,
} from "../auth/methods.ts";
import { findPasswordMethod, upsertPasswordMethod } from "../auth/methods-repository.ts";
import { hashPassword, verifyPasswordOrDecoy } from "../auth/password.ts";
import { buildSessionPayload, SessionResponseSchema } from "../auth/session-payload.ts";
import {
  clearSession,
  isFreshAuth,
  readSession,
  requireFreshAuth,
  touchAuth,
} from "../auth/session.ts";
import { requireMail } from "../mail/mailer.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { EmailSchema, PasswordSchema, signupConflict } from "./auth.ts";

// The account itself: the address that identifies it, the ways of signing into it,
// and closing it. Mounted behind requireAuth **only** — everything here is what an
// account has to be able to do *before* it has proved anything. Settling the e-mail
// is the obvious one; the sign-in methods are there because linking an IdP is the
// other way of settling it, and reads /account/methods on the way through; and
// leaving must never require proving an address first.
//
// Its profiles live one rung further in, in routes/profiles.ts, behind
// requireVerified: a profile name is a base-wide unique identity on the leaderboard,
// and an unproved address does not get to reserve those.

const log = getLogger("account");

export const accountRoutes: FastifyPluginAsyncZod = async (app) => {
  // --- The account's e-mail address ---------------------------------------
  // Two screens land here, and they are the same operation: a pre-e-mail account
  // claiming one for the first time, and an account fixing the address it typed
  // wrong before its link ever arrived. Both leave the address *claimed* — an
  // activation link goes out and only following it proves anything.
  //
  // A verified address, on the other hand, is the account's key and stays put:
  // `email_already_set`. Changing it would need proving the new one before
  // releasing the old, which is a flow of its own and doesn't exist yet.

  app.post(
    "/auth/email",
    {
      schema: { body: z.object({ email: EmailSchema }), response: { 200: SessionResponseSchema } },
    },
    async (req, reply) => {
      const account = await findAccountById(req.accountId!);
      if (!account) throw apiError("unauthorized");
      if (account.emailVerifiedAt) throw apiError("email_already_set");
      requireMail();

      await setPendingEmail(account.id, req.body.email).catch((err: unknown) => {
        throw signupConflict(err);
      });
      // Same bargain as signing up: the address is recorded, so a relay that fails
      // now costs a click on "send it again", not the whole operation.
      try {
        await sendVerification(account.id, req.body.email);
      } catch (err: unknown) {
        log.error({ err, account: account.id }, "Could not send the activation e-mail");
      }
      log.info({ account: account.id }, "Account claimed an e-mail, awaiting verification");
      return reply.send(await buildSessionPayload(reply, readSession(req)));
    },
  );

  // Send the pending link again — the answer to "nothing arrived". Throttled per
  // account: without it, a held-down button is a way of flooding someone else's
  // inbox, since the address is by definition not proved to be the sender's.
  app.post(
    "/auth/email/resend",
    { schema: { response: { 200: z.object({ email: z.string() }) } } },
    async (req, reply) => {
      const account = await findAccountById(req.accountId!);
      if (!account) throw apiError("unauthorized");
      if (!account.email) throw apiError("email_required");
      if (account.emailVerifiedAt) throw apiError("email_already_set");
      requireMail();

      const wait = await resendCooldown(account.id);
      if (wait > 0)
        throw apiError(
          "verification_throttled",
          `Another e-mail can be sent in ${wait}s (one every ${RESEND_COOLDOWN_S}s).`,
        );

      // Nothing durable to protect this time, so a relay failure is the answer.
      await sendVerification(account.id, account.email).catch((err: unknown) => {
        log.error({ err, account: account.id }, "Could not resend the activation e-mail");
        throw apiError("mail_send_failed");
      });
      return reply.send({ email: account.email });
    },
  );

  // --- Sign-in methods -----------------------------------------------------
  // A password and an external identity (Google, GitHub) are the same kind of
  // thing here: a way of proving you own the account. You can hold several, and
  // you can drop any of them but the last. Every mutation demands a recent
  // authentication, so a stranger on an unlocked device can't take an account over.

  /** The whole picture, answered by every route below so one round-trip suffices. */
  async function methodsPayload(req: FastifyRequest): Promise<AuthMethodsPayload> {
    const accountId = req.accountId!;
    const methods = await listAuthMethods(accountId);
    const linked = new Set(methods.map((m) => m.provider));
    return {
      methods,
      canRemove: methods.length > 1,
      fresh: isFreshAuth(req),
      // Configured but not linked yet: the unique index on (account_id, provider)
      // allows a single method per provider per account.
      linkable: enabledProviders().filter((p) => !linked.has(p)),
    };
  }

  app.get(
    "/account/methods",
    { schema: { response: { 200: AuthMethodsResponseSchema } } },
    async (req, reply) => reply.send(await methodsPayload(req)),
  );

  app.delete(
    "/account/methods/:provider",
    {
      schema: {
        params: z.object({ provider: z.enum(AUTH_PROVIDERS) }),
        response: { 200: AuthMethodsResponseSchema },
      },
    },
    async (req, reply) => {
      requireFreshAuth(req);
      await removeAuthMethod(req.accountId!, req.params.provider);
      return reply.send(await methodsPayload(req));
    },
  );

  // Give a password to an account that has none (one created through an IdP), so
  // it can also sign in the plain way.
  app.post(
    "/account/password",
    {
      schema: {
        body: z.object({ password: PasswordSchema }),
        response: { 200: AuthMethodsResponseSchema },
      },
    },
    async (req, reply) => {
      requireFreshAuth(req);
      const accountId = req.accountId!;
      if (await findPasswordMethod(accountId)) throw apiError("password_already_set");
      await upsertPasswordMethod(accountId, await hashPassword(req.body.password));
      log.info({ account: accountId }, "Password set");
      return reply.send(await methodsPayload(req));
    },
  );

  // Change it. Freshness alone would let a passer-by on an unlocked device lock the
  // owner out, so the current password is required too.
  app.put(
    "/account/password",
    {
      schema: {
        body: z.object({ current: PasswordSchema, password: PasswordSchema }),
        response: { 200: AuthMethodsResponseSchema },
      },
    },
    async (req, reply) => {
      requireFreshAuth(req);
      const accountId = req.accountId!;
      const method = await findPasswordMethod(accountId);
      if (!(await verifyPasswordOrDecoy(req.body.current, method?.secret)))
        throw apiError("invalid_password", "The current password is incorrect.");
      await upsertPasswordMethod(accountId, await hashPassword(req.body.password));
      log.info({ account: accountId }, "Password changed");
      return reply.send(await methodsPayload(req));
    },
  );

  // Confirm your identity to reopen the freshness window. The IdP equivalent is a
  // round-trip through /auth/oauth/:provider/start?intent=reauth.
  app.post(
    "/account/reauth",
    {
      schema: {
        body: z.object({ password: PasswordSchema }),
        response: { 200: z.object({ fresh: z.boolean() }) },
      },
    },
    async (req, reply) => {
      const method = await findPasswordMethod(req.accountId!);
      if (!method) throw apiError("no_password");
      if (!(await verifyPasswordOrDecoy(req.body.password, method.secret)))
        throw apiError("invalid_password");
      touchAuth(req, reply);
      return reply.send({ fresh: true });
    },
  );

  // Delete the whole account: profiles, games and sign-in methods cascade, and the
  // device is signed out. Lives here rather than with the game routes so an account
  // that still owes us an e-mail can leave without claiming one first. Strictly more
  // destructive than removing a single method, so it is gated the same way.
  app.delete(
    "/account",
    { schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      requireFreshAuth(req);
      await deleteAccount(req.accountId!);
      clearSession(reply);
      log.info({ account: req.accountId }, "Account deleted");
      return reply.send(await buildSessionPayload(reply, null));
    },
  );
};
