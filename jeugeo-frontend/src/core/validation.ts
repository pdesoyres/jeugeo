// The rules the API enforces on what a form sends, restated here so a mistake is
// caught before the round-trip and named under the field that carries it. The
// backend stays the one that decides (these are its Zod schemas, in
// jeugeo-backend/src/routes/auth.ts); a value that slips through here comes back as
// `validation_error`, which is deliberately vague — this module is what keeps that
// from being what people read.
//
// Each function answers the message to show, or null when the value is fine.

/** Same shape as ProfileNameSchema: a letter or a digit, then the printable rest. */
const PROFILE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} '._-]*$/u;

export const MIN_PASSWORD = 6;

/** The profile name: what the leaderboard shows, so it is checked as such. */
export function profileNameError(name: string): string | null {
  if (name.length < 3) return "Pseudo : 3 caractères minimum.";
  if (name.length > 24) return "Pseudo : 24 caractères maximum.";
  if (!PROFILE_NAME.test(name))
    return "Le pseudo ne peut contenir que des lettres, des chiffres, et les signes ' . _ -";
  return null;
}

/** Loose on purpose: a wrong address is the server's business, an empty one ours. */
export function emailError(email: string): string | null {
  if (!email) return "Saisissez votre adresse e-mail.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Saisissez une adresse e-mail valide.";
  return null;
}

/** `what` names the password in the sentence — there are three kinds of them. */
export function passwordError(password: string, what = "Mot de passe"): string | null {
  if (!password) return `${what} : saisissez-le pour continuer.`;
  if (password.length < MIN_PASSWORD) return `${what} : ${MIN_PASSWORD} caractères minimum.`;
  return null;
}
