import type { FastifyReply, FastifyRequest } from "fastify";
import { findAccountById } from "../accounts/accounts-repository.ts";
import { findProfileForAccount } from "../profiles/profiles-repository.ts";
import { apiError } from "../lib/http-error.ts";
import { clearSession } from "./session.ts";

// The three preHandler guards, meant to be added once on an encapsulated plugin so
// every child route inherits it (see routes/api.ts). They nest, one per rung of the
// sign-in ladder, and each assumes the one outside it has already run:
//
//   requireAuth     — a signed-in account, as resolved by the onRequest hook that
//                     runs above all of them (auth/session.ts).
//   requireVerified — plus an e-mail that somebody has proved to read.
//   requireProfile  — plus a profile of that account actually playing. Game data
//                     hangs off the profile, so this is what /games & co need.

/** Attaches `req.accountId` / `req.profileId` from the session, or throws 401. */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  const state = req.session;
  if (!state) throw apiError("unauthorized");
  req.accountId = state.accountId;
  req.profileId = state.profileId;
}

/**
 * Demands an e-mail address somebody has proved to read: rejects an account that
 * still has none (`email_required`, the pre-e-mail pseudos) and one that has never
 * proved the one it claimed (`email_unverified`, the activation link). That is what
 * makes both mandatory rather than suggestions the client could skip.
 *
 * It guards *more* than the game routes on purpose. A profile name is unique across
 * the whole base and is the identity the leaderboard shows, so creating or renaming
 * one from an unproved address would let anybody reserve as many leaderboard names
 * as an account may hold. Signing up already reserves one — no need to let that be
 * multiplied. What stays outside is only what an account owes us before it can get
 * anywhere: settling its e-mail, and the sign-in methods (an IdP link is the other
 * way of settling it). Leaving — `DELETE /account` — stays outside too: nobody
 * should have to prove an address to stop existing.
 */
export async function requireVerified(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const account = await findAccountById(req.accountId!);
  if (!account) {
    // The account vanished between the hook above and here. Its sessions went with
    // it (they cascade), so this is belt and braces — but a cookie naming nothing
    // has no business surviving the round-trip that noticed.
    await clearSession(req, reply);
    throw apiError("unauthorized");
  }
  if (!account.email) throw apiError("email_required");
  if (!account.emailVerifiedAt) throw apiError("email_unverified");
}

/**
 * Attaches `req.profileId` as an actual profile of the signed-in account. Runs
 * inside {@link requireVerified}, which has already vouched for the account itself,
 * so all that is left to settle is who is playing.
 */
export async function requireProfile(req: FastifyRequest): Promise<void> {
  const profile = req.profileId
    ? await findProfileForAccount(req.profileId, req.accountId!)
    : undefined;
  if (!profile) throw apiError("profile_required");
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
