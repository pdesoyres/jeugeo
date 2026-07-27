import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createAccountWithProfile,
  findAccountByEmail,
  findAccountByLegacyLogin,
} from "../accounts/accounts-repository.ts";
import { consumeAccountDeletion } from "../auth/account-deletion.ts";
import { consumeVerification, sendVerification } from "../auth/email-verification.ts";
import { enabledProviders } from "../auth/methods.ts";
import { consumePasswordReset, requestPasswordReset } from "../auth/password-reset.ts";
import { findPasswordMethod } from "../auth/methods-repository.ts";
import { hashPassword, verifyPasswordOrDecoy } from "../auth/password.ts";
import {
  buildSessionPayload,
  SessionResponseSchema,
  soleProfileId,
} from "../auth/session-payload.ts";
import { clearSession, startSession } from "../auth/session.ts";
import { requireMail } from "../mail/mailer.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { uniqueViolation } from "../lib/pg-error.ts";
import { chargeMail, limited } from "../lib/rate-limit.ts";

const log = getLogger("auth");

export const EmailSchema = z.email().max(200);
export const PasswordSchema = z.string().min(6).max(200);
/** A profile name: what the leaderboard shows. No "@", so it can't look like an e-mail. */
export const ProfileNameSchema = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} '._-]*$/u, "invalid_name");

const RegisterBody = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  profileName: ProfileNameSchema,
});

// The e-mail is the account's key, but accounts created before that migration can
// still sign in with their old pseudo until they claim one (see routes/account.ts).
const LoginBody = z.object({
  identifier: z.string().trim().min(3).max(200),
  password: PasswordSchema,
});

// Public authentication routes (mounted under /api). One account is signed in per
// device; every endpoint answers with the whole session view (account + profiles +
// active profile) so the client stays in sync in a single round-trip.
export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  // Signing up creates the account, but not a playable one: the address is claimed,
  // not proved, and the guards refuse every game route until the link we mail is
  // followed (see auth/email-verification.ts). The session starts all the same —
  // it is what lets the "check your mailbox" screen ask for another link, or fix an
  // address typed wrong.
  app.post(
    "/auth/register",
    {
      // In the mail bucket rather than a bucket of its own: signing up sends a
      // message, and a script that creates accounts is a script that sends mail.
      ...limited("mail"),
      schema: { body: RegisterBody, response: { 201: SessionResponseSchema } },
    },
    async (req, reply) => {
      // Before anything durable: an account nobody can ever activate is worse than a
      // refused sign-up, and it would hold the address hostage on its way out.
      requireMail();

      const { email, password, profileName } = req.body;
      const created = await createAccountWithProfile(
        email,
        await hashPassword(password),
        profileName,
      ).catch((err: unknown) => {
        throw signupConflict(err);
      });
      await startSession(req, reply, created.account.id, created.profile.id);

      // A relay that hiccups must not undo a sign-up that happened: the screen this
      // answer lands on offers to send another link, which is the fix either way.
      try {
        await sendVerification(created.account.id, email);
      } catch (err: unknown) {
        log.error({ err, account: created.account.id }, "Could not send the activation e-mail");
      }
      log.info({ email }, "Account registered, awaiting e-mail verification");
      return reply.code(201).send(await buildSessionPayload(req, reply));
    },
  );

  // Following the link from the mailbox. A top-level navigation, not a fetch, so
  // like the OAuth callbacks it answers a redirect into the SPA and reports what
  // happened in the query string — never a JSON error body nobody would render.
  app.get(
    "/auth/verify",
    {
      ...limited("credentials"),
      schema: { querystring: z.object({ token: z.string().min(1).max(200) }) },
    },
    async (req, reply) => {
      const outcome = await consumeVerification(req.query.token);
      const session = req.session;
      reply.header("cache-control", "no-store");

      if (!outcome.ok) {
        log.info({ code: outcome.code }, "Activation link refused");
        // Somebody is signed in: send them back to the screen that can mail another
        // link. Otherwise the sign-in screen, which is where they have to start.
        const target = session ? "/account/verify" : "/login";
        return reply.redirect(`${target}?authError=${outcome.code}`, 302);
      }

      // Verified on the device that signed up: the app re-probes its session on load
      // and the shell routes on by itself — the confirmation is landing in the game.
      // Verified elsewhere (the mail was opened on a phone, say): following a link
      // grants nothing on its own, so that device is sent to sign in, and told why.
      return reply.redirect(session ? "/" : "/login?verified=1", 302);
    },
  );

  app.post(
    "/auth/login",
    {
      // The brute-force ceiling, and the reason the credentials bucket exists: the
      // same 401 for every kind of failure buys nothing if it can be asked for all day.
      ...limited("credentials"),
      schema: { body: LoginBody, response: { 200: SessionResponseSchema } },
    },
    async (req, reply) => {
      const { identifier, password } = req.body;
      const account = identifier.includes("@")
        ? await findAccountByEmail(identifier)
        : await findAccountByLegacyLogin(identifier);
      // The same 401 covers "no such account", "wrong password" and "this account
      // has no password" — an account that signs in through Google only must not be
      // distinguishable from one that doesn't exist.
      const method = account ? await findPasswordMethod(account.id) : undefined;
      if (!account || !(await verifyPasswordOrDecoy(password, method?.secret)))
        throw apiError("invalid_credentials");

      // Land straight on the only profile; otherwise the client shows the picker.
      await startSession(req, reply, account.id, await soleProfileId(account.id));
      log.info({ account: account.id }, "Account logged in");
      return reply.code(200).send(await buildSessionPayload(req, reply));
    },
  );

  // --- Forgetting the password ---------------------------------------------
  // Public by necessity: whoever needs this cannot sign in. Which is also what makes
  // the pair below the most disclosure-prone thing in the API — the form takes an
  // e-mail address and a stranger typing addresses into it must learn nothing.

  // Ask for a link. Answers 204 whatever happened: whether an account exists at that
  // address, whether it proved it, and whether it has a password at all are all the
  // same answer (see auth/password-reset.ts). Hence no response schema either — there
  // is nothing to describe.
  app.post(
    "/auth/password/forgot",
    { ...limited("mail"), schema: { body: z.object({ email: EmailSchema }) } },
    async (req, reply) => {
      // A server that cannot send is not a secret about anyone: refuse plainly, as
      // signing up does, rather than promise a link nobody will ever receive.
      requireMail();
      // The bucket above counts the *asker*, which is all a hook can see. This counts
      // the address, which is the mailbox a link would land in — the thing actually
      // worth defending, and the only thing a botnet cannot spread out. It runs before
      // anything is looked up, on purpose: counting attempts rather than sends is what
      // keeps a 429 here from answering the question the 204 refuses to.
      await chargeMail(req, reply, req.body.email);
      await requestPasswordReset(req.body.email);
      return reply.code(204).send();
    },
  );

  // Spend one. Answers the session view like /auth/logout, because that is what it
  // leaves behind: the cookie is cleared. Following a reset link proves control of a
  // mailbox, not that the hands on this device are the account's — and the new
  // password deserves to be used at once, on the screen this lands on.
  //
  // Every *other* device is signed out too, inside the same transaction as the new
  // password (see auth/password-reset-repository.ts): taking the password back has to
  // take the account back with it, or a thief keeps the session they already had.
  app.post(
    "/auth/password/reset",
    {
      ...limited("credentials"),
      schema: {
        body: z.object({ token: z.string().min(1).max(200), password: PasswordSchema }),
        response: { 200: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const outcome = await consumePasswordReset(req.body.token, req.body.password);
      if (!outcome.ok) throw apiError(outcome.code);
      await clearSession(req, reply);
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  // --- Leaving for good ----------------------------------------------------
  // Spend the deletion link mailed by POST /account/deletion. Public because a mail
  // is opened wherever it is opened — on a phone that has never signed in, typically
  // — and because the token *is* the second key: asking took a session and a recent
  // authentication, confirming takes the mailbox that keys the account.
  //
  // A POST, deliberately, and reached from a screen rather than from the mail: a
  // GET that erased an account would be triggered by every link scanner that ever
  // prefetched a message.
  //
  // Answers the session view like /auth/password/reset, and for the same reason: the
  // account may have just been deleted from under this very device, in which case its
  // session went with it and the cookie has to go too.
  app.post(
    "/auth/account/delete",
    {
      ...limited("credentials"),
      schema: {
        body: z.object({ token: z.string().min(1).max(200) }),
        response: { 200: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const outcome = await consumeAccountDeletion(req.body.token);
      if (!outcome.ok) throw apiError(outcome.code);
      // Only when it was this device's account: the session of somebody else signed
      // in here has nothing to do with the mailbox that followed the link, and
      // signing them out would be collateral. The deleted account's own sessions are
      // already gone — they cascaded with it, this device's included.
      if (req.session?.accountId === outcome.accountId) await clearSession(req, reply);
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  app.post(
    "/auth/logout",
    { schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      await clearSession(req, reply);
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  // Which external providers this server can sign people in with: the client only
  // draws the buttons it lists, so a deployment without credentials shows none.
  app.get(
    "/auth/providers",
    { schema: { response: { 200: z.object({ providers: z.array(z.string()) }) } } },
    async (_req, reply) => reply.send({ providers: enabledProviders() }),
  );

  // The session probe: who is signed in, with which profiles.
  app.get(
    "/auth/session",
    { schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => reply.send(await buildSessionPayload(req, reply)),
  );
};

/**
 * Turn the unique-index violations of a concurrent signup into the same 409s the
 * pre-checks would have produced (the checks themselves are not transactional).
 */
export function signupConflict(err: unknown): unknown {
  switch (uniqueViolation(err)) {
    case "users_email_lower_idx":
      return apiError("email_taken");
    case "profiles_name_lower_idx":
      return apiError("profile_name_taken");
    // An external identity belongs to exactly one account: never moved, never
    // merged. Losing that race means someone else linked it first.
    case "auth_methods_provider_subject_idx":
      return apiError("identity_taken");
    case "auth_methods_account_provider_idx":
      return apiError("provider_already_linked");
    default:
      return err;
  }
}
