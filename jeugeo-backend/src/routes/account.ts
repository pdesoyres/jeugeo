import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { claimEmail, deleteAccount, findAccountById } from "../accounts/accounts-repository.ts";
import { buildSessionPayload, SessionResponseSchema } from "../auth/session-payload.ts";
import { authAt, clearSession, readSession, writeSession } from "../auth/session.ts";
import {
  createProfile,
  deleteProfile,
  findProfileForAccount,
  listProfiles,
  renameProfile,
} from "../profiles/profiles-repository.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { EmailSchema, ProfileNameSchema, signupConflict } from "./auth.ts";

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

  // Delete the whole account: profiles and games cascade, and the device is
  // signed out. Lives here rather than with the game routes so an account that
  // still owes us an e-mail can leave without claiming one first.
  app.delete(
    "/account",
    { schema: { response: { 200: SessionResponseSchema } } },
    async (req, reply) => {
      await deleteAccount(req.accountId!);
      clearSession(reply);
      log.info({ account: req.accountId }, "Account deleted");
      return reply.send(await buildSessionPayload(reply, null));
    },
  );
};
