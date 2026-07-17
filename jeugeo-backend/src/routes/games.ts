import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AccountsResponseSchema, buildAccountsPayload } from "../auth/accounts.ts";
import { readSession, removeAccount } from "../auth/session.ts";
import { insertGame, leaderboard, listGamesByUser, records } from "../games/games-repository.ts";
import { deleteUser, updateUserOptions } from "../users/users-repository.ts";

// Authenticated game data: the current user's games, the cross-user leaderboard
// and records, and the per-user options. Mounted behind requireAuth, so every
// handler can trust `req.userId`.

const RoundSchema = z.object({
  code: z.string().nullable(),
  name: z.string(),
  found: z.boolean(),
  attempts: z.number().optional(),
  distKm: z.number().optional(),
  timeMs: z.number(),
  points: z.number(),
});

const NewGameSchema = z.object({
  continent: z.string(),
  kind: z.string(),
  score: z.number().int(),
  found: z.number().int(),
  total: z.number().int(),
  perfect: z.number().int(),
  wrong: z.number().int(),
  avgTimeMs: z.number().int(),
  avgDistKm: z.number().int().nullable(),
  durationMs: z.number().int(),
  rounds: z.array(RoundSchema),
});

const GameSchema = NewGameSchema.extend({ id: z.string(), date: z.number() });

const OptionsSchema = z.object({
  attempts: z.number().int().min(1).max(5),
  lockSolved: z.boolean(),
});

export const gameRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/games", { schema: { response: { 200: z.array(GameSchema) } } }, async (req) => {
    return listGamesByUser(req.userId!);
  });

  app.post(
    "/games",
    { schema: { body: NewGameSchema, response: { 201: GameSchema } } },
    async (req, reply) => {
      const game = await insertGame(req.userId!, req.body);
      return reply.code(201).send(game);
    },
  );

  const LeaderboardEntrySchema = z.object({
    login: z.string(),
    value: z.number(),
    games: z.number(),
  });
  app.get(
    "/leaderboard",
    {
      schema: {
        querystring: z.object({ mode: z.string().default("all") }),
        response: { 200: z.array(LeaderboardEntrySchema) },
      },
    },
    async (req) => leaderboard(req.query.mode),
  );

  app.get(
    "/records",
    {
      schema: {
        querystring: z.object({ mode: z.string() }),
        response: { 200: z.object({ best: z.number(), bestAll: z.number() }) },
      },
    },
    async (req) => records(req.query.mode, req.userId!),
  );

  app.put(
    "/options",
    { schema: { body: OptionsSchema, response: { 200: OptionsSchema } } },
    async (req) => {
      await updateUserOptions(req.userId!, req.body.attempts, req.body.lockSolved);
      return req.body;
    },
  );

  // Delete the active account (its games cascade), remove it from this device and
  // fall back to another logged-in account if there is one.
  app.delete(
    "/account",
    { schema: { response: { 200: AccountsResponseSchema } } },
    async (req, reply) => {
      const s = readSession(req);
      await deleteUser(req.userId!);
      const state = s ? removeAccount(req, reply, s.cur) : { ids: [], cur: -1 };
      return reply.send(await buildAccountsPayload(reply, state));
    },
  );
};
