// Client-side session: the accounts logged in on this device and which one is
// active, backed by the API. Several accounts can be logged in at once so a family
// can switch between them without re-entering passwords; the active account (and
// the whole set) lives in a signed httpOnly cookie server-side.
import {
  apiAccounts,
  apiDeleteAccount,
  apiLogin,
  apiLogout,
  apiPutOptions,
  apiRegister,
  apiRemoveAccount,
  apiSwitchAccount,
} from "./api.ts";
import type { AccountsPayload, Options, User } from "./types.ts";

const DEFAULT_OPTIONS: Options = { attempts: 3, lockSolved: true };

let accounts: User[] = [];
let current = -1;

function apply(payload: AccountsPayload): void {
  accounts = payload.accounts;
  current = payload.current;
}

/** Accounts logged in on this device (for the switcher), in display order. */
export function accountList(): readonly User[] {
  return accounts;
}
/** Index of the active account within {@link accountList}, or -1 when logged out. */
export function currentIndex(): number {
  return current;
}
export function currentUser(): User | null {
  return accounts[current] ?? null;
}
export function currentLogin(): string | null {
  return currentUser()?.login ?? null;
}
export function isAuthed(): boolean {
  return current >= 0 && current < accounts.length;
}
export function getOptions(): Options {
  return currentUser()?.options ?? DEFAULT_OPTIONS;
}

/** Probe the session at startup: load the device's accounts, or leave it empty. */
export async function loadSession(): Promise<void> {
  try {
    apply(await apiAccounts());
  } catch {
    accounts = [];
    current = -1; // not logged in
  }
}

export async function register(login: string, password: string): Promise<void> {
  apply(await apiRegister(login, password));
}

export async function login(login: string, password: string): Promise<void> {
  apply(await apiLogin(login, password));
}

/** Log out of the active account only (fall back to another one if present). */
export async function logout(): Promise<void> {
  apply(await apiLogout());
}

/** Make the account at `index` the active one. */
export async function switchAccount(index: number): Promise<void> {
  apply(await apiSwitchAccount(index));
}

/** Remove the account at `index` from this device. */
export async function removeAccount(index: number): Promise<void> {
  apply(await apiRemoveAccount(index));
}

/** Delete the active account server-side, then drop it from this device. */
export async function deleteAccount(): Promise<void> {
  apply(await apiDeleteAccount());
}

export async function setOptions(attempts: number, lockSolved: boolean): Promise<void> {
  const saved = await apiPutOptions({ attempts, lockSolved });
  const user = currentUser();
  if (user) user.options = saved;
}
