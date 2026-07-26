import { z } from "zod";
import { config } from "../config.ts";
import type { AuthMethodRow } from "../db/schema.ts";
import { ApiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";
import { deleteMethodUnlessLast, listMethods, touchMethod } from "./methods-repository.ts";

// The rules about sign-in methods, in one place. The repository moves rows; this
// module decides what is allowed and what the client gets to see.

const log = getLogger("auth-methods");

/** An external identity provider — every way in that isn't a password of our own. */
export type IdpProvider = "google" | "github";

/** The three ways of proving you own an account. A password is one of them. */
export type AuthProvider = "password" | IdpProvider;

export const IDP_PROVIDERS: readonly IdpProvider[] = ["google", "github"];
export const AUTH_PROVIDERS: readonly AuthProvider[] = ["password", ...IDP_PROVIDERS];

export function isAuthProvider(value: string): value is AuthProvider {
  return (AUTH_PROVIDERS as readonly string[]).includes(value);
}

/**
 * The IdPs whose credentials are configured. A provider without both halves has no
 * routes and no button, so a contributor with no credentials still gets a working
 * app (see config.ts).
 */
export function enabledProviders(): IdpProvider[] {
  return IDP_PROVIDERS.filter((p) => config.auth[p] !== null);
}

// What the account screen reads. Deliberately its own endpoint rather than a field
// on the session payload: that payload is returned by every auth route, including
// the startup probe, and this data is only ever consumed by one screen.

/** A method as the client sees it: no secret, and no subject either. */
export const AuthMethodSchema = z.object({
  provider: z.string(),
  label: z.string().nullable(),
  email: z.string().nullable(),
  addedAt: z.string(),
});

export const AuthMethodsResponseSchema = z.object({
  methods: z.array(AuthMethodSchema),
  /** False when only one method is left: removing it would lock the account out. */
  canRemove: z.boolean(),
  /** Whether the last authentication is recent enough to mutate any of this. */
  fresh: z.boolean(),
  /** Configured IdPs this account hasn't linked yet. */
  linkable: z.array(z.string()),
});

export type PublicAuthMethod = z.infer<typeof AuthMethodSchema>;
export type AuthMethodsPayload = z.infer<typeof AuthMethodsResponseSchema>;

/**
 * The account's methods, password first then oldest to newest — a stable order, so
 * the account screen doesn't reshuffle between two visits. Neither `secret` nor
 * `subject` ever leaves the server: the client addresses a method by its provider.
 */
export async function listAuthMethods(accountId: string): Promise<PublicAuthMethod[]> {
  const rows = await listMethods(accountId);
  return rows
    .sort((a, b) => {
      if (a.provider !== b.provider) {
        if (a.provider === "password") return -1;
        if (b.provider === "password") return 1;
      }
      return a.createdAt.getTime() - b.createdAt.getTime();
    })
    .map((row) => ({
      provider: row.provider,
      label: row.label,
      email: row.email,
      addedAt: row.createdAt.toISOString(),
    }));
}

/**
 * Remove one way of signing in. Refuses the last one — that is the only thing
 * standing between an account and being locked out of itself.
 *
 * Removing the very method the current session was opened with is fine: the session
 * cookie is independent from it, and the last-method rule already prevents lockout.
 *
 * Never touches `accounts.email`, even when unlinking the IdP that provided it: the
 * e-mail is the account's key and its login name, so clearing it would send the
 * account back to the "claim an e-mail" screen and release the key.
 */
export async function removeAuthMethod(accountId: string, provider: AuthProvider): Promise<void> {
  const outcome = await deleteMethodUnlessLast(accountId, provider);
  if (outcome === "not_linked")
    throw new ApiError(404, "method_not_linked", "Ce mode de connexion n'est pas configuré.");
  if (outcome === "last_method")
    throw new ApiError(
      409,
      "last_auth_method",
      "Vous ne pouvez pas retirer votre dernier mode de connexion.",
    );
  log.info({ account: accountId, provider }, "Auth method removed");
}

/**
 * Record what the IdP told us this time: the display e-mail, the label, the last
 * use. Deliberately does *not* touch `accounts.email` — see CLAUDE.md: an IdP
 * sign-in must never be able to rewrite the account's key, or a changed e-mail at
 * the provider would become a way to take over someone else's account.
 *
 * Best-effort by design: this is bookkeeping, and failing it must not fail a
 * sign-in that has already succeeded.
 */
export async function reconcileMethod(
  method: AuthMethodRow,
  profile: { email: string | null; label: string | null },
): Promise<void> {
  try {
    await touchMethod(method.id, { email: profile.email, label: profile.label });
  } catch (err: unknown) {
    log.warn({ err, provider: method.provider }, "Could not refresh the auth method");
  }
}
