// Thin client for our own /api. Sends the session cookie, parses JSON on success,
// and turns error responses into a typed ApiError carrying the backend's stable
// `code` (see jeugeo-backend/src/lib/http-error.ts).
import type { AccountsPayload, Game, LeaderboardEntry, Options, Records } from "./types.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function readError(res: Response): Promise<{ error: string; code: string }> {
  try {
    const body = (await res.json()) as Partial<{ error: string; code: string }>;
    if (typeof body.error === "string" && typeof body.code === "string") return body as never;
  } catch {
    // non-JSON / empty body
  }
  return { error: "Une erreur est survenue. Réessayez.", code: "unknown_error" };
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  const { error, code } = await readError(res);
  throw new ApiError(res.status, code, error);
}

function jsonBody(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

// ---- auth / accounts ----
// The device can hold several logged-in accounts; every call returns the whole
// account list + the active index (see the backend's auth routes).
export const apiAccounts = (): Promise<AccountsPayload> => apiFetch("/api/auth/accounts");
export const apiRegister = (login: string, password: string): Promise<AccountsPayload> =>
  apiFetch("/api/auth/register", jsonBody("POST", { login, password }));
export const apiLogin = (login: string, password: string): Promise<AccountsPayload> =>
  apiFetch("/api/auth/login", jsonBody("POST", { login, password }));
export const apiLogout = (): Promise<AccountsPayload> =>
  apiFetch("/api/auth/logout", { method: "POST" });
export const apiSwitchAccount = (index: number): Promise<AccountsPayload> =>
  apiFetch("/api/auth/switch", jsonBody("POST", { index }));
export const apiRemoveAccount = (index: number): Promise<AccountsPayload> =>
  apiFetch("/api/auth/remove", jsonBody("POST", { index }));
export const apiDeleteAccount = (): Promise<AccountsPayload> =>
  apiFetch("/api/account", { method: "DELETE" });

// ---- game data ----
export const apiListGames = (): Promise<Game[]> => apiFetch("/api/games");
export const apiSaveGame = (game: Omit<Game, "id" | "date">): Promise<Game> =>
  apiFetch("/api/games", jsonBody("POST", game));
export const apiRecords = (mode: string): Promise<Records> =>
  apiFetch(`/api/records?mode=${encodeURIComponent(mode)}`);
export const apiLeaderboard = (mode: string): Promise<LeaderboardEntry[]> =>
  apiFetch(`/api/leaderboard?mode=${encodeURIComponent(mode)}`);
export const apiPutOptions = (options: Options): Promise<Options> =>
  apiFetch("/api/options", jsonBody("PUT", options));
