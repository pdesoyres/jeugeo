// The single French copy table for everything the backend can refuse, and the rule
// deciding where each refusal is shown.
//
// The API answers `{ status, code, message }` with an English, developer-facing
// message (jeugeo-backend/src/lib/http-error.ts); the OAuth round-trips, which are
// navigations rather than fetches, report the same kind of codes in the query
// string (`?authError=<code>`). Either way the code is the payload: this module is
// the only place it is turned into words.
//
// Where those words land follows one rule:
//
//   · a failure the visitor can fix in a field  → under that field (<gq-input>)
//   · a failure about the form as a whole       → in the form (<gq-message>)
//   · anything general — a 500, a lost network,
//     a code no one here knows about            → a toast
//
// A screen states the first case by naming, per code, the field it belongs to;
// everything else follows from the code alone.
import { toast } from "../../design-system/components/gq-toast.ts";
import { ApiError } from "./api.ts";
import type { AuthProvider } from "./types.ts";

/** Provider names as we show them. */
export const providerLabels: Record<AuthProvider, string> = {
  password: "Mot de passe",
  google: "Google",
  github: "GitHub",
};

const FALLBACK = "Une erreur est survenue. Réessayez.";

const MESSAGES: Record<string, string> = {
  // Nothing came back, or nothing we understand: general by nature.
  network_error: "Connexion au serveur impossible. Vérifiez votre connexion, puis réessayez.",
  unknown_error: FALLBACK,
  internal_error: "Le serveur a rencontré une erreur. Réessayez dans un instant.",
  rate_limited: "Trop de tentatives. Réessayez dans un instant.",
  bad_request: "Requête invalide.",
  forbidden: "Vous n'avez pas accès à cette action.",
  not_found: "Ressource introuvable.",
  unauthorized: "Votre session a expiré. Reconnectez-vous.",

  // Forms
  validation_error: "Certaines informations saisies sont invalides.",
  invalid_credentials: "E-mail (ou ancien pseudo) ou mot de passe incorrect.",
  invalid_password: "Mot de passe incorrect.",

  // Configuration / plumbing of an OAuth round-trip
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
  email_already_set: "Ce compte a déjà une adresse e-mail.",
  email_required: "Ajoutez une adresse e-mail à votre compte pour continuer.",
  identity_taken: "Ce compte Google / GitHub est déjà lié à un autre compte GéoQuizz.",
  provider_already_linked: "Ce mode de connexion est déjà associé à votre compte.",
  wrong_identity: "Ce n'est pas l'identité associée à votre compte.",

  // Account management
  reauth_required: "Confirmez votre identité pour continuer.",
  last_auth_method: "Vous ne pouvez pas retirer votre dernier mode de connexion.",
  method_not_linked: "Ce mode de connexion n'est pas configuré.",
  password_already_set: "Ce compte a déjà un mot de passe.",
  no_password: "Ce compte n'a pas de mot de passe : confirmez avec Google ou GitHub.",

  // Profiles
  profile_required: "Choisissez un profil pour jouer.",
  profile_name_taken: "Ce pseudo est déjà pris. Choisissez-en un autre.",
  no_such_profile: "Ce profil n'existe pas.",
  too_many_profiles: "Vous avez atteint le nombre maximal de profils pour ce compte.",
  last_profile: "Un compte doit garder au moins un profil. Supprimez le compte entier si besoin.",
};

/**
 * Codes no form can do anything about: they say the request never made it, or that
 * something broke on the way. Their home is a toast, not a field.
 */
const GENERAL_CODES = new Set([
  "network_error",
  "unknown_error",
  "internal_error",
  "rate_limited",
  "bad_request",
  "forbidden",
  "not_found",
  "unauthorized",
]);

/** The code of anything thrown at us — `network_error` when the request never landed. */
export function errorCode(err: unknown): string {
  return err instanceof ApiError ? err.code : "network_error";
}

/** The message for a code, or a generic sentence. */
export function messageForCode(code: string | null): string | null {
  if (!code) return null;
  return MESSAGES[code] ?? FALLBACK;
}

/** What to show a visitor for a failure, whatever it is. */
export function errorMessage(err: unknown): string {
  return MESSAGES[errorCode(err)] ?? FALLBACK;
}

/** Show a failure that belongs to no form. */
export function toastError(err: unknown): void {
  logUnknown(err);
  toast(errorMessage(err), "error");
}

/**
 * Where a form shows a failure: the name of one of its fields, and/or copy of its
 * own when the general wording would read oddly in that particular spot.
 */
export type FieldMap = Record<string, string | { field?: string; message?: string }>;

/** A failure with a home: a field of the form, or the form itself (`field: null`). */
export interface Failure {
  field: string | null;
  message: string;
}

/**
 * Sort a failure out: toast it if it is general and return null, otherwise hand it
 * back for the form to place. `fields` names, per code, the field it is about — and
 * claiming a code that way keeps even a general one inside the form.
 */
export function reportFailure(err: unknown, fields: FieldMap = {}): Failure | null {
  const code = errorCode(err);
  const claim = fields[code];
  const claimed = typeof claim === "string" ? { field: claim } : claim;
  const message = claimed?.message ?? errorMessage(err);
  if (claimed) return { field: claimed.field ?? null, message };
  if (GENERAL_CODES.has(code) || !(code in MESSAGES)) {
    logUnknown(err);
    toast(message, "error");
    return null;
  }
  return { field: null, message };
}

/** The message for a field of a form, given the failure showing (if it is its own). */
export function fieldError(failure: Failure | null, name: string): string | null {
  return failure && failure.field === name ? failure.message : null;
}

/** The message the form itself shows: the one that belongs to no field of it. */
export function formError(failure: Failure | null): string | null {
  return failure && failure.field === null ? failure.message : null;
}

/** The backend's own English sentence is for us, not for the visitor: log it. */
function logUnknown(err: unknown): void {
  if (err instanceof ApiError) console.warn(`API ${err.status} ${err.code}: ${err.message}`);
  else console.warn("Request failed", err);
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
  const error = messageForCode(params.get("authError"));
  const message = error ?? linkedMessage(params.get("linked"));
  if (!message) return null;
  history.replaceState({}, "", cleanPath);
  return { message, kind: error ? "error" : "ok" };
}
