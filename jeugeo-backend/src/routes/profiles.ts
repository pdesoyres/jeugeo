import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { buildSessionPayload, SessionResponseSchema } from "../auth/session-payload.ts";
import { setSessionProfile } from "../auth/session.ts";
import {
  createProfileUnlessFull,
  deleteProfile,
  findProfileForAccount,
  listProfiles,
  renameProfile,
} from "../profiles/profiles-repository.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { limited } from "../lib/rate-limit.ts";
import { ProfileNameSchema, signupConflict } from "./auth.ts";

// The players inside an account: creating one, switching to another, renaming and
// deleting. Every route answers the whole session view, so the client never needs a
// second round-trip to know who is playing now.
//
// Mounted behind requireVerified, one rung below the game routes: a profile name is
// unique base-wide and is what the leaderboard shows, so reserving one is not
// something an unproved address gets to do (see auth/guards.ts). Switching profile
// is not an authentication, which `setSessionProfile` is what says: it moves the
// session's profile and leaves its `authAt` alone.

const log = getLogger("profiles");

/** Enough for a family; keeps the picker readable and the leaderboard honest. */
const MAX_PROFILES = 6;

const IdParams = z.object({ id: z.uuid() });

export const profileRoutes: FastifyPluginAsyncZod = async (app) => {
  // The two routes that take a name are in the account bucket, since a profile name is
  // unique base-wide: without a ceiling, a script could walk the name space to find out
  // which ones are taken. Switching profile is left to the API net — it is a click in
  // the header menu, and it reserves nothing.
  app.post(
    "/profiles",
    {
      ...limited("account"),
      schema: {
        body: z.object({ name: ProfileNameSchema }),
        response: { 201: SessionResponseSchema },
      },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      // The ceiling is counted and the row inserted in one transaction, behind a lock
      // on the account: a count read before the insert would let a burst of requests
      // all see the same "not full yet" and every one of them go through.
      const profile = await createProfileUnlessFull(accountId, req.body.name, MAX_PROFILES).catch(
        (err: unknown) => {
          throw signupConflict(err);
        },
      );
      if (profile === "too_many")
        throw apiError("too_many_profiles", `An account is limited to ${MAX_PROFILES} profiles.`);
      // A brand-new profile takes over: you create it to play with it.
      await setSessionProfile(req, profile.id);
      return reply.code(201).send(await buildSessionPayload(req, reply));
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
      await setSessionProfile(req, profile.id);
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  app.patch(
    "/profiles/:id",
    {
      ...limited("account"),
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
      return reply.send(await buildSessionPayload(req, reply));
    },
  );

  // Delete a profile and everything it played. Every session that was playing it
  // loses it (the foreign key sets it null, here and on the family's other devices),
  // and the active profile is re-resolved by buildSessionPayload — which falls back
  // to the last remaining one.
  app.delete(
    "/profiles/:id",
    {
      ...limited("account"),
      schema: { params: IdParams, response: { 200: SessionResponseSchema } },
    },
    async (req, reply) => {
      const accountId = req.accountId!;
      const profile = await findProfileForAccount(req.params.id, accountId);
      if (!profile) throw apiError("no_such_profile");
      const all = await listProfiles(accountId);
      if (all.length <= 1) throw apiError("last_profile");

      await deleteProfile(profile.id);
      log.info({ account: accountId, profile: profile.id }, "Profile deleted");
      return reply.send(await buildSessionPayload(req, reply));
    },
  );
};
