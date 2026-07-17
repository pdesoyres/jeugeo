import type { FastifyReply } from "fastify";
import { z } from "zod";
import { findUserById } from "../users/users-repository.ts";
import { type SessionState, writeSession } from "./session.ts";

// The public view of a device's session: the accounts logged in on it and which
// one is active. This is what the frontend needs to render the account switcher.
// (User ids never leave the server — the client refers to accounts by index.)

export const AccountSummarySchema = z.object({
  login: z.string(),
  options: z.object({ attempts: z.number(), lockSolved: z.boolean() }),
});

export const AccountsResponseSchema = z.object({
  accounts: z.array(AccountSummarySchema),
  current: z.number(),
});

export type AccountsPayload = z.infer<typeof AccountsResponseSchema>;

const EMPTY: AccountsPayload = { accounts: [], current: -1 };

/**
 * Resolve a session state to its public account list. Prunes any id whose user no
 * longer exists (e.g. deleted on another device) and rewrites the cookie when the
 * pruning changed the list or the active index.
 */
export async function buildAccountsPayload(
  reply: FastifyReply,
  state: SessionState | null,
): Promise<AccountsPayload> {
  if (!state || state.ids.length === 0) return EMPTY;

  const activeId = state.ids[state.cur];
  const rows = await Promise.all(state.ids.map((id) => findUserById(id)));
  const kept = rows.flatMap((u) =>
    u
      ? [{ id: u.id, login: u.login, options: { attempts: u.attempts, lockSolved: u.lockSolved } }]
      : [],
  );

  if (kept.length === 0) {
    writeSession(reply, { ids: [], cur: -1 });
    return EMPTY;
  }

  let current = kept.findIndex((k) => k.id === activeId);
  if (current < 0) current = 0;
  if (kept.length !== state.ids.length || current !== state.cur)
    writeSession(reply, { ids: kept.map((k) => k.id), cur: current });

  return { accounts: kept.map((k) => ({ login: k.login, options: k.options })), current };
}
