import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.ts";
import { ApiError } from "../lib/http-error.ts";

// Session handling via a signed cookie holding the user id. Signing/verification
// uses SESSION_SECRET (registered on @fastify/cookie in server.ts).

const COOKIE = "session";
const MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days
// Secure cookies in production (the public site is https); off for local http dev.
const SECURE = config.links.website.startsWith("https://");

export function setSession(reply: FastifyReply, userId: string): void {
  reply.setCookie(COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    secure: SECURE,
    path: "/",
    signed: true,
    maxAge: MAX_AGE_S,
  });
}

export function clearSession(reply: FastifyReply): void {
  reply.clearCookie(COOKIE, { path: "/" });
}

/** The authenticated user id from the signed session cookie, or null. */
export function sessionUserId(req: FastifyRequest): string | null {
  const raw = req.cookies[COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  return unsigned.valid && unsigned.value ? unsigned.value : null;
}

/**
 * preHandler guard for protected routes: attaches `req.userId` or throws 401.
 * Add it once on an encapsulated plugin so every child route inherits it.
 */
export async function requireAuth(req: FastifyRequest): Promise<void> {
  const userId = sessionUserId(req);
  if (!userId) throw new ApiError(401, "unauthorized", "Connexion requise.");
  req.userId = userId;
}

declare module "fastify" {
  interface FastifyRequest {
    /** Set by {@link requireAuth} on authenticated routes. */
    userId?: string;
  }
}
