import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { buildSessionPayload, SessionResponseSchema } from "../auth/session-payload.ts";
import { authAt, readSession, writeSession } from "../auth/session.ts";
import {
  createProfile,
  deleteProfile,
  findProfileForAccount,
  listProfiles,
  renameProfile,
} from "../profiles/profiles-repository.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { ProfileNameSchema, signupConflict } from "./auth.ts";

// The players inside an account: creating one, switching to another, renaming and
// deleting. Every route answers the whole session view, so the client never needs a
// second round-trip to know who is playing now.
//
// Mounted behind requireVerified, one rung below the game routes: a profile name is
// unique base-wide and is what the leaderboard shows, so reserving one is not
// something an unproved address gets to do (see auth/guards.ts). Switching profile
// is not an authentication either way, so `at` is carried over untouched by the
// routes that rewrite the cookie.

const log = getLogger("profiles");

/** Enough for a family; keeps the picker readable and the leaderboard honest. */
const MAX_PROFILES = 6;

const IdParams = z.object({ id: z.uuid() });

export const profileRoutes: FastifyPluginAsyncZod = async (app) => {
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
        throw apiError("too_many_profiles", `An account is limited to ${MAX_PROFILES} profiles.`);

      const profile = await createProfile(accountId, req.body.name).catch((err: unknown) => {
        throw signupConflict(err);
      });
      // A brand-new profile takes over: you create it to play with it.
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
      if (!profile) throw apiError("no_such_profile");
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
      if (!profile) throw apiError("no_such_profile");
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
      if (!profile) throw apiError("no_such_profile");
      const all = await listProfiles(accountId);
      if (all.length <= 1) throw apiError("last_profile");

      await deleteProfile(profile.id);
      log.info({ account: accountId, profile: profile.id }, "Profile deleted");
      return reply.send(await buildSessionPayload(reply, readSession(req)));
    },
  );
};
