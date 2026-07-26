// Client-side session: the account signed in on this device, its profiles, and
// which profile is playing — backed by the API. One account, several profiles
// (family style): the account holds the credentials, the profile is the player,
// and the games/stats belong to the profile. The whole thing lives in a signed
// httpOnly cookie server-side; this module is just its mirror.
import {
  apiClaimEmail,
  apiCreateProfile,
  apiDeleteAccount,
  apiDeleteProfile,
  apiLogin,
  apiLogout,
  apiPutOptions,
  apiRegister,
  apiRenameProfile,
  apiSelectProfile,
  apiSession,
} from "./api.ts";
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

/** Migrate this account to an e-mail login (its pseudo stays as a profile). */
export async function claimEmail(email: string): Promise<void> {
  apply(await apiClaimEmail(email));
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

/** Delete the whole account server-side (profiles + games) and sign out. */
export async function deleteAccount(): Promise<void> {
  apply(await apiDeleteAccount());
}

export async function setOptions(attempts: number, lockSolved: boolean): Promise<void> {
  const saved = await apiPutOptions({ attempts, lockSolved });
  const profile = currentProfile();
  if (profile) profile.options = saved;
}
