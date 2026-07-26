// French copy for the outcomes an OAuth round-trip reports back in the query string
// (`?authError=<code>` / `?linked=<provider>`). The codes are the backend's stable
// ones — see jeugeo-backend/src/routes/oauth.ts — and this table is the only place
// they are turned into words.
import type { AuthProvider } from "./types.ts";

/** Provider names as we show them. */
export const providerLabels: Record<AuthProvider, string> = {
  password: "Mot de passe",
  google: "Google",
  github: "GitHub",
};

const MESSAGES: Record<string, string> = {
  // Configuration / plumbing
  provider_disabled: "Ce mode de connexion n'est pas disponible sur ce serveur.",
  oauth_flow_expired: "Session expirée. Réessayez.",
  oauth_bad_state: "Session expirée. Réessayez.",
  oauth_denied: "Connexion annulée.",
  oauth_failed: "La connexion a échoué. Réessayez.",
  oauth_profile_failed: "Impossible de lire votre profil chez le fournisseur. Réessayez.",
  session_changed: "Votre session a changé entre-temps. Reconnectez-vous et réessayez.",

  // Identity rules
  idp_email_missing:
    "Votre compte Google / GitHub doit avoir une adresse e-mail vérifiée pour être utilisé ici.",
  email_taken:
    "Un compte utilise déjà cette adresse e-mail. Connectez-vous à ce compte, puis ajoutez ce mode de connexion depuis Mon compte.",
  identity_taken: "Ce compte Google / GitHub est déjà lié à un autre compte GéoQuizz.",
  provider_already_linked: "Ce mode de connexion est déjà associé à votre compte.",
  wrong_identity: "Ce n'est pas l'identité associée à votre compte.",

  // Account management (also raised as JSON by the /account routes)
  reauth_required: "Confirmez votre identité pour continuer.",
  last_auth_method: "Vous ne pouvez pas retirer votre dernier mode de connexion.",
  method_not_linked: "Ce mode de connexion n'est pas configuré.",
  password_already_set: "Ce compte a déjà un mot de passe.",
  no_password: "Ce compte n'a pas de mot de passe : confirmez avec Google ou GitHub.",
  invalid_credentials: "Mot de passe incorrect.",
};

/** The message for a code, or a generic fallback. */
export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return MESSAGES[code] ?? "Une erreur est survenue. Réessayez.";
}

/** The success message for a `?linked=` value. */
export function linkedMessage(value: string | null): string | null {
  if (!value) return null;
  if (value === "already") return "Ce mode de connexion était déjà associé à votre compte.";
  const label = providerLabels[value as AuthProvider] ?? value;
  return `${label} est maintenant associé à votre compte.`;
}

/**
 * Read an outcome out of the current URL and wipe it from the address bar, so a
 * refresh doesn't replay the message. Returns null when there is nothing to say.
 *
 * The router ignores query strings, so an `?authError=` survives the navigation
 * intact and is read here, on mount.
 */
export function takeUrlOutcome(
  cleanPath: string,
): { message: string; kind: "error" | "ok" } | null {
  const params = new URLSearchParams(location.search);
  const error = authErrorMessage(params.get("authError"));
  const linked = linkedMessage(params.get("linked"));
  if (!error && !linked) return null;
  history.replaceState({}, "", cleanPath);
  return error ? { message: error, kind: "error" } : { message: linked!, kind: "ok" };
}
