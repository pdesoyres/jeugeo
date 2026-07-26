import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createAccountWithProfile,
  findAccountByEmail,
  findAccountByLegacyLogin,
} from "../accounts/accounts-repository.ts";
import { enabledProviders } from "../auth/methods.ts";
import { findPasswordMethod } from "../auth/methods-repository.ts";
import { hashPassword, verifyPasswordOrDecoy } from "../auth/password.ts";
import {
  buildSessionPayload,
  SessionResponseSchema,
  soleProfileId,
} from "../auth/session-payload.ts";
import { clearSession, readSession, startSession } from "../auth/session.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { uniqueViolation } from "../lib/pg-error.ts";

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
  app.post(
    "/auth/register",
    { schema: { body: RegisterBody, response: { 201: SessionResponseSchema } } },
    async (req, reply) => {
      const { email, password, profileName } = req.body;
      const created = await createAccountWithProfile(
        email,
        await hashPassword(password),
        profileName,
      ).catch((err: unknown) => {
        throw signupConflict(err);
      });
      const state = startSession(reply, created.account.id, created.profile.id);
      log.info({ email }, "Account registered");
      return reply.code(201).send(await buildSessionPayload(reply, state));
    },
  );

  app.post(
    "/auth/login",
    { schema: { body: LoginBody, response: { 200: SessionResponseSchema } } },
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
        throw new ApiError(
          401,
          "invalid_credentials",
          "E-mail (ou ancien pseudo) ou mot de passe incorrect.",
        );

      // Land straight on the only profile; otherwise the client shows the picker.
      const state = startSession(reply, account.id, await soleProfileId(account.id));
      log.info({ account: account.id }, "Account logged in");
      return reply.code(200).send(await buildSessionPayload(reply, state));
    },
  );

  app.post(
    "/auth/logout",
    { schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      clearSession(reply);
      return reply.send(await buildSessionPayload(reply, null));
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
    async (req, reply) => reply.send(await buildSessionPayload(reply, readSession(req))),
  );
};

/**
 * Turn the unique-index violations of a concurrent signup into the same 409s the
 * pre-checks would have produced (the checks themselves are not transactional).
 */
export function signupConflict(err: unknown): unknown {
  switch (uniqueViolation(err)) {
    case "users_email_lower_idx":
      return new ApiError(409, "email_taken", "Cette adresse e-mail est déjà utilisée.");
    case "profiles_name_lower_idx":
      return new ApiError(409, "profile_name_taken", "Ce pseudo de profil est déjà pris.");
    // An external identity belongs to exactly one account: never moved, never
    // merged. Losing that race means someone else linked it first.
    case "auth_methods_provider_subject_idx":
      return new ApiError(
        409,
        "identity_taken",
        "Ce compte Google / GitHub est déjà lié à un autre compte GéoQuizz.",
      );
    case "auth_methods_account_provider_idx":
      return new ApiError(
        409,
        "provider_already_linked",
        "Ce compte est déjà lié à ce fournisseur.",
      );
    default:
      return err;
  }
}
