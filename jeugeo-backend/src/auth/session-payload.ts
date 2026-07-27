import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { findAccountById } from "../accounts/accounts-repository.ts";
import { listProfiles } from "../profiles/profiles-repository.ts";
import { clearSession, setSessionProfile } from "./session.ts";

// The public view of a session: the signed-in account, its profiles, and which
// profile is playing. Every auth/account route answers with this exact shape, so
// one round-trip always leaves the client fully in sync.
//
// The account's id never leaves the server; profiles are addressed by their id
// (they are not secrets — a profile name is public on the leaderboard anyway).

export const ProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  options: z.object({ attempts: z.number(), lockSolved: z.boolean() }),
});

export const SessionResponseSchema = z.object({
  account: z
    .object({
      email: z.string().nullable(),
      // Whether anyone ever proved to read that address. False means an activation
      // link is pending: the client shows the "check your mailbox" screen, and the
      // game routes refuse everything (see auth/guards.ts).
      emailVerified: z.boolean(),
      // The pre-e-mail pseudo, still set while the account hasn't claimed an
      // e-mail: the client shows it on the "claim your e-mail" screen.
      legacyLogin: z.string().nullable(),
    })
    .nullable(),
  profiles: z.array(ProfileSchema),
  currentProfileId: z.string().nullable(),
});

export type SessionPayload = z.infer<typeof SessionResponseSchema>;

const LOGGED_OUT: SessionPayload = { account: null, profiles: [], currentProfileId: null };

/**
 * The profile to land on right after signing in: the only one there is, or none —
 * in which case the client shows the picker. Same rule as
 * {@link buildSessionPayload} applies when it settles the active profile, so a
 * fresh account and a migrated legacy account never see a one-entry picker.
 */
export async function soleProfileId(accountId: string): Promise<string | null> {
  const profiles = await listProfiles(accountId);
  return profiles.length === 1 ? profiles[0]!.id : null;
}

/**
 * The public view of the session this request carries (`req.session`, resolved by
 * the hook in auth/session.ts — a route that has just opened or ended one has left
 * it there too). Ends the session when the account no longer exists, and settles the
 * active profile: an unknown (or missing) one falls back to the only profile when
 * there is just one — so a fresh account and a migrated legacy account never see the
 * profile picker.
 */
export async function buildSessionPayload(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<SessionPayload> {
  const state = req.session;
  if (!state) return LOGGED_OUT;

  const account = await findAccountById(state.accountId);
  if (!account) {
    await clearSession(req, reply);
    return LOGGED_OUT;
  }

  const profiles = await listProfiles(account.id);
  let currentProfileId = profiles.some((p) => p.id === state.profileId) ? state.profileId : null;
  if (!currentProfileId && profiles.length === 1) currentProfileId = profiles[0]!.id;
  // Settling the profile is not an authentication, so `authAt` stays where it is —
  // this runs on every session probe, and refreshing it would silently keep the
  // step-up window open forever.
  if (currentProfileId !== state.profileId) await setSessionProfile(req, currentProfileId);

  return {
    account: {
      email: account.email,
      emailVerified: account.emailVerifiedAt !== null,
      legacyLogin: account.legacyLogin,
    },
    profiles: profiles.map((p) => ({
      id: p.id,
      name: p.name,
      options: { attempts: p.attempts, lockSolved: p.lockSolved },
    })),
    currentProfileId,
  };
}
