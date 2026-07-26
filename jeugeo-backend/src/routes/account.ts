import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { claimEmail, deleteAccount, findAccountById } from "../accounts/accounts-repository.ts";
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
  authAt,
  clearSession,
  isFreshAuth,
  readSession,
  requireFreshAuth,
  touchAuth,
  writeSession,
} from "../auth/session.ts";
import {
  createProfile,
  deleteProfile,
  findProfileForAccount,
  listProfiles,
  renameProfile,
} from "../profiles/profiles-repository.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { EmailSchema, PasswordSchema, ProfileNameSchema, signupConflict } from "./auth.ts";

// Managing the signed-in account and its profiles. Mounted behind requireAuth
// only (not requireProfile): claiming an e-mail and picking a profile are exactly
// what an account has to do *before* it is allowed near the game routes.

const log = getLogger("account");

/** Enough for a family; keeps the picker readable and the leaderboard honest. */
const MAX_PROFILES = 6;

const IdParams = z.object({ id: z.uuid() });

export const accountRoutes: FastifyPluginAsyncZod = async (app) => {
  // Migration of a pre-e-mail account: attach an e-mail, retire the old pseudo
  // (it lives on as the account's first profile).
  app.post(
    "/auth/claim-email",
    {
      schema: { body: z.object({ email: EmailSchema }), response: { 200: SessionResponseSchema } },
    },
    async (req, reply) => {
      const account = await findAccountById(req.accountId!);
      if (!account) throw new ApiError(401, "unauthorized", "Connexion requise.");
      if (account.email)
        throw new ApiError(409, "email_already_set", "Ce compte a déjà une adresse e-mail.");

      await claimEmail(account.id, req.body.email).catch((err: unknown) => {
        throw signupConflict(err);
      });
      log.info({ account: account.id }, "Account claimed an e-mail");
      return reply.send(await buildSessionPayload(reply, readSession(req)));
    },
  );

  app.post(
    "/profiles",
    {
      schema: {
        body: z.object({ name: ProfileNameSchema }),
        response: { 201: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      const existing = await listProfiles(accountId);
      if (existing.length >= MAX_PROFILES)
        throw new ApiError(
          409,
          "too_many_profiles",
          `Un compte est limité à ${MAX_PROFILES} profils.`,
        );

      const profile = await createProfile(accountId, req.body.name).catch((err: unknown) => {
        throw signupConflict(err);
      });
      // A brand-new profile takes over: you create it to play with it. Switching
      // profile is not an authentication, so `at` is carried over as it is.
      const state = writeSession(reply, { accountId, profileId: profile.id, at: authAt(req) });
      return reply.code(201).send(await buildSessionPayload(reply, state));
    },
  );

  // Switch to another profile of this account (no password: family style).
  app.post(
    "/profiles/select",
    {
      schema: {
        body: z.object({ profileId: z.uuid() }),
        response: { 200: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      const profile = await findProfileForAccount(req.body.profileId, accountId);
      if (!profile) throw new ApiError(403, "no_such_profile", "Ce profil n'existe pas.");
      const state = writeSession(reply, { accountId, profileId: profile.id, at: authAt(req) });
      return reply.send(await buildSessionPayload(reply, state));
    },
  );

  app.patch(
    "/profiles/:id",
    {
      schema: {
        params: IdParams,
        body: z.object({ name: ProfileNameSchema }),
        response: { 200: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const profile = await findProfileForAccount(req.params.id, req.accountId!);
      if (!profile) throw new ApiError(403, "no_such_profile", "Ce profil n'existe pas.");
      await renameProfile(profile.id, req.body.name).catch((err: unknown) => {
        throw signupConflict(err);
      });
      return reply.send(await buildSessionPayload(reply, readSession(req)));
    },
  );

  // Delete a profile and everything it played. The active profile is re-resolved
  // by buildSessionPayload (it falls back to the last remaining one).
  app.delete(
    "/profiles/:id",
    { schema: { params: IdParams, response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      const accountId = req.accountId!;
      const profile = await findProfileForAccount(req.params.id, accountId);
      if (!profile) throw new ApiError(403, "no_such_profile", "Ce profil n'existe pas.");
      const all = await listProfiles(accountId);
      if (all.length <= 1)
        throw new ApiError(
          400,
          "last_profile",
          "Un compte doit garder au moins un profil. Supprimez le compte entier si besoin.",
        );

      await deleteProfile(profile.id);
      log.info({ account: accountId, profile: profile.id }, "Profile deleted");
      return reply.send(await buildSessionPayload(reply, readSession(req)));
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
      if (await findPasswordMethod(accountId))
        throw new ApiError(409, "password_already_set", "Ce compte a déjà un mot de passe.");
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
        throw new ApiError(
          401,
          "invalid_credentials",
          "Mot de passe actuel incorrect : le mot de passe n'a pas été changé.",
        );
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
      if (!method)
        throw new ApiError(
          400,
          "no_password",
          "Ce compte n'a pas de mot de passe : confirmez avec Google ou GitHub.",
        );
      if (!(await verifyPasswordOrDecoy(req.body.password, method.secret)))
        throw new ApiError(401, "invalid_credentials", "Mot de passe incorrect.");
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
