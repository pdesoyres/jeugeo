import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { clearSession, sessionUserId, setSession } from "../auth/session.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import type { UserRow } from "../db/schema.ts";
import { createUser, findUserById, findUserByLogin } from "../users/users-repository.ts";

const log = getLogger("auth");

const Credentials = z.object({
  login: z.string().trim().min(3).max(24),
  password: z.string().min(6).max(200),
});

// The public shape of the current user: login (also the display name) + options.
const UserResponse = z.object({
  login: z.string(),
  options: z.object({ attempts: z.number(), lockSolved: z.boolean() }),
});

function toUser(u: UserRow): z.infer<typeof UserResponse> {
  return { login: u.login, options: { attempts: u.attempts, lockSolved: u.lockSolved } };
}

// Authentication routes (public, mounted under /api). Register, login, logout and
// the session probe. A successful register/login sets the signed session cookie.
export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    "/auth/register",
    { schema: { body: Credentials, response: { 201: UserResponse } } },
    async (req, reply) => {
      const { login, password } = req.body;
      if (await findUserByLogin(login))
        throw new ApiError(409, "login_taken", "Ce pseudo est déjà pris.");
      const user = await createUser(login, await hashPassword(password));
      setSession(reply, user.id);
      log.info({ login }, "User registered");
      return reply.code(201).send(toUser(user));
    },
  );

  app.post(
    "/auth/login",
    { schema: { body: Credentials, response: { 200: UserResponse } } },
    async (req, reply) => {
      const { login, password } = req.body;
      const user = await findUserByLogin(login);
      if (!user || !(await verifyPassword(password, user.passwordHash)))
        throw new ApiError(401, "invalid_credentials", "Pseudo ou mot de passe incorrect.");
      setSession(reply, user.id);
      log.info({ login }, "User logged in");
      return reply.code(200).send(toUser(user));
    },
  );

  app.post("/auth/logout", async (_req, reply) => {
    clearSession(reply);
    return reply.code(204).send();
  });

  app.get("/auth/me", { schema: { response: { 200: UserResponse } } }, async (req, reply) => {
    const userId = sessionUserId(req);
    const user = userId ? await findUserById(userId) : undefined;
    if (!user) throw new ApiError(401, "unauthorized", "Non connecté.");
    return reply.code(200).send(toUser(user));
  });
};
