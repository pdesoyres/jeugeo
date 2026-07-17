// Client-side session: the current authenticated user and their options, backed
// by the API. Replaces the old localStorage store — accounts live server-side now.
import { apiDeleteAccount, apiLogin, apiLogout, apiMe, apiPutOptions, apiRegister } from "./api.ts";
import type { Options, User } from "./types.ts";

const DEFAULT_OPTIONS: Options = { attempts: 3, lockSolved: true };

let user: User | null = null;

export function currentUser(): User | null {
  return user;
}
export function currentLogin(): string | null {
  return user?.login ?? null;
}
export function isAuthed(): boolean {
  return user !== null;
}
export function getOptions(): Options {
  return user?.options ?? DEFAULT_OPTIONS;
}

/** Probe the session at startup: set the current user, or leave it null. */
export async function loadSession(): Promise<void> {
  try {
    user = await apiMe();
  } catch {
    user = null; // not logged in
  }
}

export async function register(login: string, password: string): Promise<void> {
  user = await apiRegister(login, password);
}

export async function login(login: string, password: string): Promise<void> {
  user = await apiLogin(login, password);
}

export async function logout(): Promise<void> {
  await apiLogout();
  user = null;
}

export async function deleteAccount(): Promise<void> {
  await apiDeleteAccount();
  user = null;
}

export async function setOptions(attempts: number, lockSolved: boolean): Promise<void> {
  const saved = await apiPutOptions({ attempts, lockSolved });
  if (user) user.options = saved;
}
