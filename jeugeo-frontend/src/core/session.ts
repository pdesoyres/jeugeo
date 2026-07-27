// Client-side session: the account signed in on this device, its profiles, and
// which profile is playing — backed by the API. One account, several profiles
// (family style): the account holds the credentials, the profile is the player,
// and the games/stats belong to the profile. The whole thing lives in a signed
// httpOnly cookie server-side; this module is just its mirror.
import {
  apiConfirmAccountDeletion,
  apiCreateProfile,
  apiDeleteProfile,
  apiLogin,
  apiLogout,
  apiPutOptions,
  apiRegister,
  apiRenameProfile,
  apiResendVerification,
  apiResetPassword,
  apiSelectProfile,
  apiSession,
  apiSetEmail,
} from "./api.ts";
import { navigate, paths, reloadRoute } from "./router.ts";
import type { Account, Options, Profile, SessionPayload } from "./types.ts";

const DEFAULT_OPTIONS: Options = { attempts: 3, lockSolved: true };

let account: Account | null = null;
let profiles: Profile[] = [];
let currentId: string | null = null;

function apply(payload: SessionPayload): void {
  account = payload.account;
  profiles = payload.profiles;
  currentId = payload.currentProfileId;
}

/** The signed-in account, or null when logged out. */
export function currentAccount(): Account | null {
  return account;
}
/** Whether an account is signed in (it may still owe us an e-mail or a profile). */
export function isAuthed(): boolean {
  return account !== null;
}
/**
 * A pre-e-mail account that hasn't claimed one yet: the app must send it to the
 * claim screen, and the API refuses game data until it does.
 */
export function needsEmail(): boolean {
  return account !== null && account.email === null;
}
/**
 * An account that claimed an address but never proved it: an activation link is
 * waiting in a mailbox. Blocking in the same way, and for the same reason — the API
 * refuses game data with `email_unverified` until the link is followed.
 */
export function needsVerification(): boolean {
  return account !== null && account.email !== null && !account.emailVerified;
}
/** The address an activation link was sent to, for the screen that says so. */
export function pendingEmail(): string | null {
  return account?.email ?? null;
}
/** The profiles of the signed-in account, oldest first. */
export function profileList(): readonly Profile[] {
  return profiles;
}
export function currentProfile(): Profile | null {
  return profiles.find((p) => p.id === currentId) ?? null;
}
/** The name of the profile playing — the identity shown everywhere in the UI. */
export function currentProfileName(): string | null {
  return currentProfile()?.name ?? null;
}
/** Whether a profile is selected: the last gate before playing. */
export function hasProfile(): boolean {
  return currentProfile() !== null;
}
export function getOptions(): Options {
  return currentProfile()?.options ?? DEFAULT_OPTIONS;
}

/**
 * How far up the sign-in ladder this device is. Playing needs every rung: an
 * account, an address on it (pre-e-mail accounts have to claim one), that address
 * proved by following the link mailed to it, and a profile to play as. The API
 * enforces the same ladder — this is what keeps the screens ahead of its refusals.
 */
export type Stage = "login" | "email" | "verify" | "profile" | "ok";

export function stage(): Stage {
  if (!isAuthed()) return "login";
  if (needsEmail()) return "email";
  if (needsVerification()) return "verify";
  if (!hasProfile()) return "profile";
  return "ok";
}

/** The screen a stage demands — where anything that moved the session sends you. */
export function stagePath(current: Stage = stage()): string {
  switch (current) {
    case "login":
      return paths.login;
    case "email":
      return paths.claimEmail;
    case "verify":
      return paths.verifyEmail;
    case "profile":
      return paths.profiles;
    case "ok":
      return paths.menu;
  }
}

/**
 * The refusals that say this device is standing on a rung the server no longer
 * grants it. They are not failures a screen can show: the mirror in this module is
 * simply behind the truth — the session expired or was signed out elsewhere, the
 * account had its address left unproved (or was deleted) from another device, the
 * profile that was playing is gone. Every one of them is a 401 or a 403 raised by a
 * guard rather than by a handler (see jeugeo-backend/src/auth/guards.ts), and every
 * one of them means the same thing: re-read the session, and go where the ladder
 * then says. When it says `login`, that *is* the forced sign-out.
 *
 * Deliberately not in here, though they are 403s too: `reauth_required`, which asks
 * for a step-up and would lose the very session it needs (the account page routes it
 * to <gq-confirm>), and `no_such_profile`, which is about one profile of a session
 * that is otherwise fine.
 */
const LADDER_CODES = new Set([
  "unauthorized",
  "email_required",
  "email_unverified",
  "profile_required",
]);

/** Whether a refusal means the ladder moved under us — see {@link LADDER_CODES}. */
export function isLadderFailure(code: string): boolean {
  return LADDER_CODES.has(code);
}

/**
 * Re-read the session and go to the screen the ladder now demands. Re-resolving in
 * place when that is where we already stand is what makes the current screen redraw
 * from the corrected mirror instead of keeping its stale copy.
 */
export async function resyncLadder(): Promise<void> {
  await loadSession();
  const next = stagePath();
  if (location.pathname === next) reloadRoute();
  else navigate(next);
}

/** Probe the session at startup: load the account & profiles, or stay logged out. */
export async function loadSession(): Promise<void> {
  try {
    apply(await apiSession());
  } catch {
    account = null;
    profiles = [];
    currentId = null; // not logged in
  }
}

export async function register(
  email: string,
  password: string,
  profileName: string,
): Promise<void> {
  apply(await apiRegister(email, password, profileName));
}

/** `identifier` is an e-mail, or the old pseudo of a not-yet-migrated account. */
export async function login(identifier: string, password: string): Promise<void> {
  apply(await apiLogin(identifier, password));
}

export async function logout(): Promise<void> {
  apply(await apiLogout());
}

/**
 * Claim an address for this account — a legacy one migrating to an e-mail login (its
 * pseudo stays as a profile), or one correcting a typo before its link arrived. The
 * account is left unverified either way: a fresh link goes out to the new address.
 */
export async function setEmail(email: string): Promise<void> {
  apply(await apiSetEmail(email));
}

/** Ask for the pending activation link again. Refused if one just went out. */
export async function resendVerification(): Promise<void> {
  await apiResendVerification();
}

/**
 * Choose a new password from a link mailed to the account's address. It signs this
 * device out — the server clears the cookie — so the mirror takes the empty session
 * the call answers with, exactly as a logout does.
 */
export async function resetPassword(token: string, password: string): Promise<void> {
  apply(await apiResetPassword(token, password));
}

/** Create a profile and start playing as it. */
export async function createProfile(name: string): Promise<void> {
  apply(await apiCreateProfile(name));
}

export async function selectProfile(id: string): Promise<void> {
  apply(await apiSelectProfile(id));
}

export async function renameProfile(id: string, name: string): Promise<void> {
  apply(await apiRenameProfile(id, name));
}

/** Delete a profile and all of its games (refused on the account's last one). */
export async function deleteProfile(id: string): Promise<void> {
  apply(await apiDeleteProfile(id));
}

/**
 * Spend a deletion link: the account, its profiles and all their games are erased.
 * The session goes with them when this device was signed into that account, so the
 * mirror takes the empty session the call answers with, exactly as a logout does —
 * and keeps whatever session this device held for *another* account.
 */
export async function confirmAccountDeletion(token: string): Promise<void> {
  apply(await apiConfirmAccountDeletion(token));
}

export async function setOptions(attempts: number, lockSolved: boolean): Promise<void> {
  const saved = await apiPutOptions({ attempts, lockSolved });
  const profile = currentProfile();
  if (profile) profile.options = saved;
}
