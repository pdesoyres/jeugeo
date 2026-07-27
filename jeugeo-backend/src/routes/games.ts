import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { insertGame, leaderboard, listGamesByProfile, records } from "../games/games-repository.ts";
import { MAX_ZONE_POINTS, MAX_ZONES, maxZones } from "../games/modes.ts";
import { updateProfileOptions } from "../profiles/profiles-repository.ts";

// Game data for the profile currently playing: its games, the cross-profile
// leaderboard and records, and its own options. Mounted behind requireProfile, so
// every handler can trust `req.profileId`.

// What a stored game looks like on its way back out. Deliberately as loose as the
// table is: every row ever written has to serialise, including the ones from before
// anything was checked and the ones played on a mode that has since gone away.
const RoundSchema = z.object({
  code: z.string().nullable(),
  name: z.string(),
  found: z.boolean(),
  attempts: z.number().optional(),
  distKm: z.number().optional(),
  timeMs: z.number(),
  points: z.number(),
});

const GameFieldsSchema = z.object({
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

const GameSchema = GameFieldsSchema.extend({ id: z.string(), date: z.number() });

// What a game may be *reported* as, which is another matter entirely. The browser
// plays the game and computes the score, and there is no second source to check it
// against — but these rows are not the reporter's own business: `/leaderboard` and
// `/records` are a `max()` over them across every profile, so one player's payload
// decides what every other player sees, and a row nobody can outscore can never be
// repaired. What can be checked therefore is: the mode has to be one that exists, the
// game has to be a size that mode plays, and every number has to be one that mode
// could have produced (the ceilings live in games/modes.ts). A perfect game and a
// forged one still look alike — that is what a client-computed score costs — but a
// game can no longer claim a mode nobody plays, a hundred zones on a thirteen-zone
// mode, or a score its own rounds do not add up to.

/** Lives per zone, the ceiling `PUT /options` puts on them: what `wrong` adds up to. */
const MAX_ATTEMPTS = 5;
/** Half the Earth's circumference: no two points on it are further apart. */
const MAX_DIST_KM = 20_100;
/** What the integer columns hold, some 24 days — a tab left open all week is not a forgery. */
const MAX_MS = 2_147_483_647;
/** Room for the longest zone name any of the datasets carries, and no more. */
const MAX_NAME = 200;

const ReportedRoundSchema = RoundSchema.extend({
  code: z.string().max(MAX_NAME).nullable(),
  name: z.string().max(MAX_NAME),
  attempts: z.number().int().min(0).max(MAX_ATTEMPTS).optional(),
  distKm: z.number().int().min(0).max(MAX_DIST_KM).optional(),
  timeMs: z.number().int().min(0).max(MAX_MS),
  points: z.number().int().min(0).max(MAX_ZONE_POINTS),
});

const NewGameSchema = GameFieldsSchema.extend({
  kind: z.string().max(MAX_NAME),
  score: z.number().int().min(0),
  found: z.number().int().min(0),
  total: z.number().int().min(1),
  perfect: z.number().int().min(0),
  wrong: z.number().int().min(0),
  avgTimeMs: z.number().int().min(0).max(MAX_MS),
  avgDistKm: z.number().int().min(0).max(MAX_DIST_KM).nullable(),
  durationMs: z.number().int().min(0).max(MAX_MS),
  rounds: z.array(ReportedRoundSchema).max(MAX_ZONES),
}).superRefine((game, ctx) => {
  const fail = (field: string, message: string): void => {
    ctx.addIssue({ code: "custom", path: [field], message });
  };
  const zones = maxZones(game.continent);
  if (zones === null) {
    fail("continent", "No such mode.");
    return;
  }
  // How big the game was is the mode's business, not the reporter's: it is what the
  // raw score on that mode is compared against, and what the cross-mode ranking
  // divides by (`score / total / 1000`).
  if (game.total > zones) fail("total", `This mode plays at most ${zones} zones.`);
  if (game.rounds.length > game.total) fail("rounds", "More rounds than zones played.");
  if (game.found > game.total) fail("found", "More zones found than played.");
  if (game.perfect > game.found) fail("perfect", "More zones found faultlessly than found.");
  if (game.wrong > game.total * MAX_ATTEMPTS) fail("wrong", "More wrong tries than lives.");
  // And the score is what the rounds add up to — the client sums exactly these
  // points into it, round by round. Which, with a zone worth `MAX_ZONE_POINTS` at
  // the very most and no more rounds than the mode has zones, is what puts a
  // ceiling on the whole thing.
  const played = game.rounds.reduce((sum, round) => sum + round.points, 0);
  if (game.score > played) fail("score", "Score above what the rounds add up to.");
});

const OptionsSchema = z.object({
  attempts: z.number().int().min(1).max(MAX_ATTEMPTS),
  lockSolved: z.boolean(),
});

export const gameRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/games", { schema: { response: { 200: z.array(GameSchema) } } }, async (req) => {
    return listGamesByProfile(req.profileId!);
  });

  app.post(
    "/games",
    { schema: { body: NewGameSchema, response: { 201: GameSchema } } },
    async (req, reply) => {
      const game = await insertGame(req.profileId!, req.body);
      return reply.code(201).send(game);
    },
  );

  const LeaderboardEntrySchema = z.object({
    name: z.string(),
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
    async (req) => records(req.query.mode, req.profileId!),
  );

  // Options belong to the profile: in a family account everyone gets their own
  // difficulty.
  app.put(
    "/options",
    { schema: { body: OptionsSchema, response: { 200: OptionsSchema } } },
    async (req) => {
      await updateProfileOptions(req.profileId!, req.body.attempts, req.body.lockSolved);
      return req.body;
    },
  );
};
