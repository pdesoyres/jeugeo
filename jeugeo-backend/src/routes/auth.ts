import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AccountsResponseSchema, buildAccountsPayload } from "../auth/accounts.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { addAccount, readSession, removeAccount, switchAccount } from "../auth/session.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { createUser, findUserByLogin } from "../users/users-repository.ts";

const log = getLogger("auth");

const Credentials = z.object({
  login: z.string().trim().min(3).max(24),
  password: z.string().min(6).max(200),
});

const IndexBody = z.object({ index: z.number().int().min(0) });

// Authentication routes (public, mounted under /api). A device can hold several
// logged-in accounts at once (see auth/session.ts); register/login *add* an
// account and make it active, switch/remove/logout manage the set, and
// /auth/accounts returns the switcher's data. Every endpoint answers with the
// current account list so the client stays in sync.
export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    "/auth/register",
    { schema: { body: Credentials, response: { 201: AccountsResponseSchema } } },
    async (req, reply) => {
      const { login, password } = req.body;
      if (await findUserByLogin(login))
        throw new ApiError(409, "login_taken", "Ce pseudo est déjà pris.");
      const user = await createUser(login, await hashPassword(password));
      const state = addAccount(req, reply, user.id);
      log.info({ login }, "User registered");
      return reply.code(201).send(await buildAccountsPayload(reply, state));
    },
  );

  app.post(
    "/auth/login",
    { schema: { body: Credentials, response: { 200: AccountsResponseSchema } } },
    async (req, reply) => {
      const { login, password } = req.body;
      const user = await findUserByLogin(login);
      if (!user || !(await verifyPassword(password, user.passwordHash)))
        throw new ApiError(401, "invalid_credentials", "Pseudo ou mot de passe incorrect.");
      const state = addAccount(req, reply, user.id);
      log.info({ login }, "User logged in");
      return reply.code(200).send(await buildAccountsPayload(reply, state));
    },
  );

  // Log out of the active account only (remove it from this device) and fall back
  // to another logged-in account if there is one.
  app.post(
    "/auth/logout",
    { schema: { response: { 200: AccountsResponseSchema } } },
    async (req, reply) => {
      const s = readSession(req);
      const state = s ? removeAccount(req, reply, s.cur) : { ids: [], cur: -1 };
      return reply.send(await buildAccountsPayload(reply, state));
    },
  );

  // The accounts logged in on this device (for the switcher), and the active one.
  app.get(
    "/auth/accounts",
    { schema: { response: { 200: AccountsResponseSchema } } },
    async (req, reply) => reply.send(await buildAccountsPayload(reply, readSession(req))),
  );

  app.post(
    "/auth/switch",
    { schema: { body: IndexBody, response: { 200: AccountsResponseSchema } } },
    async (req, reply) => {
      const state = switchAccount(req, reply, req.body.index);
      return reply.send(await buildAccountsPayload(reply, state));
    },
  );

  app.post(
    "/auth/remove",
    { schema: { body: IndexBody, response: { 200: AccountsResponseSchema } } },
    async (req, reply) => {
      const state = removeAccount(req, reply, req.body.index);
      return reply.send(await buildAccountsPayload(reply, state));
    },
  );
};
