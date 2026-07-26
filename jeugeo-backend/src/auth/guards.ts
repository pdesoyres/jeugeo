import type { FastifyReply, FastifyRequest } from "fastify";
import { findAccountById } from "../accounts/accounts-repository.ts";
import { findProfileForAccount } from "../profiles/profiles-repository.ts";
import { ApiError } from "../lib/http-error.ts";
import { clearSession, readSession } from "./session.ts";

// The two preHandler guards, meant to be added once on an encapsulated plugin so
// every child route inherits them (see routes/api.ts):
//
//   requireAuth    — a signed-in account (cookie only, no database round-trip).
//   requireProfile — plus a claimed e-mail and a profile actually playing. Game
//                    data hangs off the profile, so this is what /games & co need.

/** Attaches `req.accountId` / `req.profileId` from the cookie, or throws 401. */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  const state = readSession(req);
  if (!state) throw new ApiError(401, "unauthorized", "Connexion requise.");
  req.accountId = state.accountId;
  req.profileId = state.profileId;
}

/**
 * Attaches `req.profileId` as a *verified* profile of the signed-in account.
 * Rejects accounts that still have no e-mail (`email_required`): that is what
 * makes the migration of the old pseudo-only accounts mandatory rather than a
 * suggestion the client could skip.
 */
export async function requireProfile(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const account = await findAccountById(req.accountId!);
  if (!account) {
    // The account vanished (deleted elsewhere) but the cookie survived.
    clearSession(reply);
    throw new ApiError(401, "unauthorized", "Connexion requise.");
  }
  if (!account.email)
    throw new ApiError(
      403,
      "email_required",
      "Ajoutez une adresse e-mail à votre compte pour continuer.",
    );

  const profile = req.profileId
    ? await findProfileForAccount(req.profileId, account.id)
    : undefined;
  if (!profile) throw new ApiError(403, "profile_required", "Choisissez un profil pour jouer.");
  req.profileId = profile.id;
}

declare module "fastify" {
  interface FastifyRequest {
    /** Set by {@link requireAuth} on authenticated routes. */
    accountId?: string;
    /** Set by {@link requireAuth}; guaranteed to exist and belong to the account after {@link requireProfile}. */
    profileId?: string | null;
  }
}
