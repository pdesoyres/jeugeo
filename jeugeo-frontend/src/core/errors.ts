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
//   · a guard saying we are no longer entitled
//     to this screen                            → the screen the ladder demands
//
// A screen states the first case by naming, per code, the field it belongs to;
// everything else follows from the code alone. The last one is the reason nothing
// here is ever the end of the story: a refused round-trip can also mean the session
// moved (or died) behind our back, and then the answer is a screen, not a sentence.
import { toast } from "../design-system/components/gq-toast.ts";
import { ApiError } from "./api.ts";
import { isLadderFailure, resyncLadder } from "./session.ts";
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
  email_already_set: "Ce compte a déjà une adresse e-mail confirmée.",
  email_required: "Ajoutez une adresse e-mail à votre compte pour continuer.",
  email_unverified: "Confirmez votre adresse e-mail pour continuer.",

  // L'activation par e-mail
  mail_unavailable:
    "L'envoi d'e-mails n'est pas configuré sur ce serveur : la création de compte est indisponible.",
  mail_send_failed: "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.",
  verification_invalid:
    "Ce lien d'activation n'est pas valide. Il a peut-être déjà servi : demandez-en un nouveau.",
  verification_expired:
    "Ce lien d'activation a expiré (il ne vaut qu'une heure). Demandez-en un nouveau ci-dessous.",
  // Le nombre d'e-mails autorisés est réglable côté serveur, donc pas de délai chiffré
  // ici : c'est l'en-tête retry-after qui le porte.
  verification_throttled:
    "Plusieurs e-mails viennent d'être envoyés. Patientez un moment avant d'en redemander un.",

  // Le mot de passe oublié
  reset_invalid:
    "Ce lien de réinitialisation n'est plus valide. Il a peut-être déjà servi : demandez-en un nouveau.",
  reset_expired:
    "Ce lien de réinitialisation a expiré (il ne vaut que 30 minutes). Demandez-en un nouveau.",
  // La suppression du compte, qui passe par un lien envoyé par e-mail
  deletion_by_link:
    "La suppression se confirme depuis le lien envoyé à votre adresse e-mail. Demandez-en un ci-dessous.",
  deletion_invalid:
    "Ce lien de suppression n'est plus valide. Il a peut-être déjà servi : votre compte est peut-être déjà supprimé.",
  deletion_expired:
    "Ce lien de suppression a expiré (il ne vaut que 30 minutes). Demandez-en un nouveau depuis Mon compte.",
  deletion_throttled:
    "Plusieurs e-mails viennent d'être envoyés. Patientez un moment avant d'en redemander un.",

  identity_taken: "Ce compte Google / GitHub est déjà lié à un autre compte GéoQuizz.",
  provider_already_linked: "Ce mode de connexion est déjà associé à votre compte.",
  wrong_identity: "Ce n'est pas l'identité associée à votre compte.",

  // Account management
  reauth_required: "Confirmez votre identité pour continuer.",
  last_auth_method: "Vous ne pouvez pas retirer votre dernier mode de connexion.",
  method_not_linked: "Ce mode de connexion n'est pas configuré.",
  password_already_set: "Ce compte a déjà un mot de passe.",
  no_password: "Ce compte n'a pas de mot de passe : confirmez avec Google ou GitHub.",
  no_such_session: "Cette session n'existe plus : elle a déjà été fermée ou a expiré.",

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

/**
 * The message for a code, or a generic sentence.
 *
 * A code is not always ours: an OAuth round-trip reports its own in the query string
 * (`?authError=`), and a query string is written by whoever wrote the link. So the
 * table is asked by own key — `MESSAGES` is an object literal, and indexing one with
 * `constructor` or `toString` answers a function rather than undefined, which would
 * end up on screen as the sentence. A key it never declared is a failure we know
 * nothing about, and reads as one.
 */
export function messageForCode(code: string | null): string | null {
  if (!code) return null;
  if (!Object.hasOwn(MESSAGES, code)) return FALLBACK;
  return MESSAGES[code] ?? FALLBACK;
}

/** What to show a visitor for a failure, whatever it is. */
export function errorMessage(err: unknown): string {
  return MESSAGES[errorCode(err)] ?? FALLBACK;
}

/**
 * A refusal that says the server put this device lower on the sign-in ladder than
 * the screen it is looking at: not something to display, something to leave (see
 * core/session.ts). Whether it lands on the login screen, the claim-e-mail screen,
 * the "check your mailbox" one or the profile picker is the ladder's business.
 *
 * The message is still spoken, because a screen changing under one's feet has to say
 * why — and the copy for those codes is written for exactly that moment ("Votre
 * session a expiré", "Confirmez votre adresse e-mail pour continuer"). Returns true
 * when it took the failure over, leaving the caller with nothing to show.
 */
function ladderMoved(err: unknown, code: string): boolean {
  if (!isLadderFailure(code)) return false;
  logUnknown(err);
  toast(errorMessage(err), "error");
  void resyncLadder();
  return true;
}

/**
 * The word said when the app sends someone back to the login screen of its own
 * accord — a revalidation that found the session gone (see <gq-app>). The other rungs
 * of the ladder land on screens that explain themselves; this one would read as a bug
 * without a reason given.
 */
export function toastSessionExpired(): void {
  toast(messageForCode("unauthorized") ?? FALLBACK, "error");
}

/** Show a failure that belongs to no form. */
export function toastError(err: unknown): void {
  if (ladderMoved(err, errorCode(err))) return;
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
 *
 * A ladder failure is settled before any of that: no field of a form we are about to
 * leave can be about it, so a screen cannot claim one.
 */
export function reportFailure(err: unknown, fields: FieldMap = {}): Failure | null {
  const code = errorCode(err);
  if (ladderMoved(err, code)) return null;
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

/**
 * The success message for a `?verified=1`: the activation link was followed on a
 * device where nobody is signed in (the mail opened on a phone, typically), so the
 * account still has to sign in — and deserves to know its address is now settled.
 */
function verifiedMessage(value: string | null): string | null {
  return value ? "Votre adresse e-mail est confirmée. Connectez-vous pour jouer." : null;
}

/**
 * The success message for a `?reset=1`: a password was just chosen from a link, and
 * the reset signed this device out on purpose — so the login screen is where it lands,
 * and the new password is what gets it back in.
 */
function resetMessage(value: string | null): string | null {
  return value ? "Votre mot de passe est modifié. Connectez-vous avec le nouveau." : null;
}

/**
 * The success message for a `?deleted=1`: an account was just erased from a mailed
 * link. It lands on the login screen because there is nothing left to be signed into
 * — and saying so is all that is left to say.
 */
function deletedMessage(value: string | null): string | null {
  return value ? "Votre compte et toutes ses parties ont été supprimés." : null;
}

/**
 * The success message for a `?linked=` value — `already`, or the provider the OAuth
 * callback names, and nothing else.
 *
 * That value comes out of the URL, and this sentence is shown in the app's own voice,
 * as a confirmed success, to a visitor who need not be signed in. So whatever names no
 * provider we hold a label for says nothing at all, rather than being repeated back as
 * if we had confirmed it: a link anyone can mail must not get to write the copy of the
 * login screen. Own key again, for the reason `messageForCode` states — a plain lookup
 * would take `constructor` for a label.
 */
export function linkedMessage(value: string | null): string | null {
  if (!value) return null;
  if (value === "already") return "Ce mode de connexion était déjà associé à votre compte.";
  if (!Object.hasOwn(providerLabels, value)) return null;
  return `${providerLabels[value as AuthProvider]} est maintenant associé à votre compte.`;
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
  const message =
    error ??
    linkedMessage(params.get("linked")) ??
    verifiedMessage(params.get("verified")) ??
    resetMessage(params.get("reset")) ??
    deletedMessage(params.get("deleted"));
  if (!message) return null;
  history.replaceState({}, "", cleanPath);
  return { message, kind: error ? "error" : "ok" };
}
