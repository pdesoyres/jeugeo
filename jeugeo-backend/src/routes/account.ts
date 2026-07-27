import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  deleteAccount,
  findAccountById,
  setPendingEmail,
} from "../accounts/accounts-repository.ts";
import { requestAccountDeletion } from "../auth/account-deletion.ts";
import { listDevices, SessionsResponseSchema } from "../auth/devices.ts";
import { sendVerification } from "../auth/email-verification.ts";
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
import { clearSession, isFreshAuth, requireFreshAuth, touchAuth } from "../auth/session.ts";
import { deleteSessionOfAccount } from "../auth/sessions-repository.ts";
import { requireMail } from "../mail/mailer.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { limited } from "../lib/rate-limit.ts";
import { EmailSchema, PasswordSchema, signupConflict } from "./auth.ts";

// The account itself: the address that identifies it, the ways of signing into it,
// the devices it is open on, and closing it. Mounted behind requireAuth **only** —
// everything here is what an account has to be able to do *before* it has proved
// anything. Settling the e-mail is the obvious one; the sign-in methods are there
// because linking an IdP is the other way of settling it, and reads /account/methods
// on the way through; and leaving must never require proving an address first.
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
  //
  // It takes a step-up, like every other sensitive mutation of this file. The address
  // named here becomes the account's key the moment the link is followed — and with
  // it the recovery channel that `/auth/password/forgot` opens the account through,
  // while `commitVerification` retires the pseudo a legacy account was signing in
  // with. A session on its own must therefore not be enough: it would turn holding an
  // unlocked device (or an adopted legacy cookie, whose `authAt` is stale by design)
  // into owning the account. The other way of settling an unproved address already
  // demands exactly this — routes/oauth.ts refuses a stale session on `intent=link`
  // and hands over to /account/confirm — and this is what makes the two agree.

  app.post(
    "/auth/email",
    {
      ...limited("mail"),
      schema: { body: z.object({ email: EmailSchema }), response: { 200: SessionResponseSchema } },
    },
    async (req, reply) => {
      requireFreshAuth(req);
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
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  // Send the pending link again — the answer to "nothing arrived". In the mail bucket
  // like everything that sends, and the route where it matters most: without it, a
  // held-down button is a way of flooding someone else's inbox, since the address is
  // by definition not proved to be the sender's. Signed in, so the bucket counts the
  // account, which is what a change of network cannot shake off.
  app.post(
    "/auth/email/resend",
    {
      ...limited("mail", "verification_throttled"),
      schema: { response: { 200: z.object({ email: z.string() }) } },
    },
    async (req, reply) => {
      const account = await findAccountById(req.accountId!);
      if (!account) throw apiError("unauthorized");
      if (!account.email) throw apiError("email_required");
      if (account.emailVerifiedAt) throw apiError("email_already_set");
      requireMail();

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
  // you can drop any of them but the last. Every mutation demands a proof that the
  // hands on the keyboard own the account, so a stranger on an unlocked device
  // can't take it over — a recent authentication, or, where there is one to ask
  // for, the current password (see the PUT below).

  /**
   * The whole picture, answered by every route below so one round-trip suffices.
   * `fresh` is read straight from the session, which a route that *just*
   * authenticated has already moved (`touchAuth` writes the row and the request's
   * copy of it), so there is nothing to pass along.
   */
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
      ...limited("account"),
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
  // it can also sign in the plain way. There is no current password to ask for —
  // that is the whole point of this route — so freshness is the only proof
  // available, and it is demanded.
  app.post(
    "/account/password",
    {
      // In the account bucket and not the credentials one: it checks no secret, it
      // sets one. What guards it is the step-up.
      ...limited("account"),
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

  // Change it. The only route here that asks for no step-up, because it carries its
  // own: the current password is the very proof `/account/reauth` asks for, so
  // demanding freshness on top would send someone to type the same secret twice. It
  // is the current password that keeps a passer-by on an unlocked device from locking
  // the owner out — and it protects the change even when the window *is* open, which
  // freshness alone never did.
  //
  // Which is also why it opens that window: typing the password is authenticating,
  // exactly as `/account/reauth` is, and the cookie says when that last happened.
  app.put(
    "/account/password",
    {
      // The credentials bucket, because it asks for the current password: it is one of
      // the three places in the API where a password can be guessed at.
      ...limited("credentials"),
      schema: {
        body: z.object({ current: PasswordSchema, password: PasswordSchema }),
        response: { 200: AuthMethodsResponseSchema },
      },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      const method = await findPasswordMethod(accountId);
      if (!(await verifyPasswordOrDecoy(req.body.current, method?.secret)))
        throw apiError("invalid_password", "The current password is incorrect.");
      await upsertPasswordMethod(accountId, await hashPassword(req.body.password));
      await touchAuth(req);
      log.info({ account: accountId }, "Password changed");
      return reply.send(await methodsPayload(req));
    },
  );

  // Confirm your identity to reopen the freshness window. The IdP equivalent is a
  // round-trip through /auth/oauth/:provider/start?intent=reauth.
  app.post(
    "/account/reauth",
    {
      ...limited("credentials"),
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
      await touchAuth(req);
      return reply.send({ fresh: true });
    },
  );

  // --- Open sessions -------------------------------------------------------
  // The other half of making a session revocable: seeing the list and being able to
  // say "not that one". Here rather than one rung in, with the sign-in methods,
  // because they are the same question asked twice — who can get in, and who is
  // already in — and neither waits on an address being proved.
  //
  // No step-up, deliberately, and it is the one mutation of this file without one.
  // A step-up proves the hands on the keyboard own the account; what this does is
  // *remove* an access, so the worst a passer-by on an unlocked device can do with
  // it is sign that account out of its other devices — a nuisance, never a takeover,
  // and they already hold the session anyway. Meanwhile the person it is really for
  // is someone who just realised a stranger is signed in, and making them find their
  // password first is friction at the exact wrong moment.

  app.get(
    "/account/sessions",
    { schema: { response: { 200: SessionsResponseSchema } } },
    async (req, reply) => reply.send(await listDevices(req.accountId!, req.session?.id ?? null)),
  );

  app.delete(
    "/account/sessions/:id",
    {
      ...limited("account"),
      schema: { params: z.object({ id: z.uuid() }), response: { 200: SessionsResponseSchema } },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      // Scoped to this account in the statement itself, so another account's session
      // and one that has just expired are the same answer — and neither is a way of
      // learning that some id exists.
      if (!(await deleteSessionOfAccount(req.params.id, accountId)))
        throw apiError("no_such_session");
      // Ending the session asking *is* signing out, so the cookie goes with it. The
      // client re-probes and the shell routes to the sign-in screen by itself.
      if (req.session?.id === req.params.id) await clearSession(req, reply);
      log.info({ account: accountId }, "Session ended from the account screen");
      return reply.send(await listDevices(accountId, req.session?.id ?? null));
    },
  );

  // --- Leaving ------------------------------------------------------------
  // Deleting an account erases its profiles, all their games, records and options,
  // and every session it was open on — the one thing here that cannot be undone. So
  // it takes two keys rather than one: this screen asks (a session, and a recent
  // authentication, as every sensitive operation here), and the mailbox that keys the
  // account confirms. Neither an unlocked device nor a stolen session is enough on
  // its own, and somebody who never asked has only to ignore the mail.
  //
  // Both routes live at this rung rather than one further in for the same reason as
  // the e-mail ones: nobody should have to prove an address to stop existing.

  // Ask for the link. Answers the address it went to, which is what the screen says
  // back — the account's key, not necessarily the mailbox in front of the visitor.
  app.post(
    "/account/deletion",
    {
      ...limited("mail", "deletion_throttled"),
      schema: { response: { 200: z.object({ email: z.string() }) } },
    },
    async (req, reply) => {
      requireFreshAuth(req);
      const account = await findAccountById(req.accountId!);
      if (!account) throw apiError("unauthorized");
      // An unproved address is a claim, not a channel: it may well be a stranger's,
      // and a link mailed there would hand them the account's erasure. Those accounts
      // leave through the DELETE below instead.
      if (!account.email || !account.emailVerifiedAt) throw apiError("email_unverified");
      requireMail();

      // Nothing durable is riding on this — the account is deleted by the link, not
      // by the asking — so a relay that refuses is the answer, and asking again is
      // the fix.
      await requestAccountDeletion(account.id, account.email).catch((err: unknown) => {
        log.error({ err, account: account.id }, "Could not send the account deletion e-mail");
        throw apiError("mail_send_failed");
      });
      log.info({ account: account.id }, "Account deletion link requested");
      return reply.send({ email: account.email });
    },
  );

  // Leaving on the spot, for an account with nothing proved: a legacy one that never
  // claimed an address, or one whose claim is still waiting on a link. There is no
  // mailbox to confirm through, and being unable to prove an address must never mean
  // being stuck with the account — so the step-up is the only key there is.
  //
  // An account that *has* proved its address is refused here (`deletion_by_link`):
  // it has the second key, and using it is not optional.
  app.delete(
    "/account",
    { ...limited("account"), schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      requireFreshAuth(req);
      const account = await findAccountById(req.accountId!);
      if (!account) throw apiError("unauthorized");
      if (account.emailVerifiedAt) throw apiError("deletion_by_link");
      // The account's sessions cascade with it — every device it was open on, not
      // just this one — so all that is left here is the cookie.
      await deleteAccount(account.id);
      await clearSession(req, reply);
      log.info({ account: account.id }, "Account deleted");
      return reply.send(await buildSessionPayload(req, reply));
    },
  );
};
