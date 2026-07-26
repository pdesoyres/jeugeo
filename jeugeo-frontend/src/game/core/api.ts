// Thin client for our own /api. Sends the session cookie, parses JSON on success,
// and turns error responses into a typed ApiError carrying the backend's stable
// `code` (see jeugeo-backend/src/lib/http-error.ts).
import type {
  AuthMethodsPayload,
  AuthProvider,
  Game,
  LeaderboardEntry,
  Options,
  ProvidersPayload,
  Records,
  SessionPayload,
} from "./types.ts";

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

// ---- auth / account / profiles ----
// One account is signed in per device, with several profiles inside it; every
// call returns the whole session view (account + profiles + active profile), so
// the client never needs a second round-trip to refresh it.
export const apiSession = (): Promise<SessionPayload> => apiFetch("/api/auth/session");
export const apiRegister = (
  email: string,
  password: string,
  profileName: string,
): Promise<SessionPayload> =>
  apiFetch("/api/auth/register", jsonBody("POST", { email, password, profileName }));
export const apiLogin = (identifier: string, password: string): Promise<SessionPayload> =>
  apiFetch("/api/auth/login", jsonBody("POST", { identifier, password }));
export const apiLogout = (): Promise<SessionPayload> =>
  apiFetch("/api/auth/logout", { method: "POST" });
/** Migrate a pre-e-mail account: attach an e-mail, retire its old pseudo. */
export const apiClaimEmail = (email: string): Promise<SessionPayload> =>
  apiFetch("/api/auth/claim-email", jsonBody("POST", { email }));
export const apiCreateProfile = (name: string): Promise<SessionPayload> =>
  apiFetch("/api/profiles", jsonBody("POST", { name }));
export const apiSelectProfile = (profileId: string): Promise<SessionPayload> =>
  apiFetch("/api/profiles/select", jsonBody("POST", { profileId }));
export const apiRenameProfile = (id: string, name: string): Promise<SessionPayload> =>
  apiFetch(`/api/profiles/${id}`, jsonBody("PATCH", { name }));
export const apiDeleteProfile = (id: string): Promise<SessionPayload> =>
  apiFetch(`/api/profiles/${id}`, { method: "DELETE" });
export const apiDeleteAccount = (): Promise<SessionPayload> =>
  apiFetch("/api/account", { method: "DELETE" });

// ---- sign-in methods ----
// A password and an external identity (Google, GitHub) are the same kind of thing:
// a way of proving you own the account. These all answer the same payload, so the
// account screen refreshes in one round-trip.
export const apiProviders = (): Promise<ProvidersPayload> => apiFetch("/api/auth/providers");
export const apiAuthMethods = (): Promise<AuthMethodsPayload> => apiFetch("/api/account/methods");
export const apiUnlinkMethod = (provider: AuthProvider): Promise<AuthMethodsPayload> =>
  apiFetch(`/api/account/methods/${provider}`, { method: "DELETE" });
export const apiSetPassword = (password: string): Promise<AuthMethodsPayload> =>
  apiFetch("/api/account/password", jsonBody("POST", { password }));
export const apiChangePassword = (current: string, password: string): Promise<AuthMethodsPayload> =>
  apiFetch("/api/account/password", jsonBody("PUT", { current, password }));
/** Confirm the identity with a password, reopening the step-up window. */
export const apiReauthPassword = (password: string): Promise<{ fresh: boolean }> =>
  apiFetch("/api/account/reauth", jsonBody("POST", { password }));

/**
 * Where to send the browser to start an OAuth round-trip. Deliberately not an
 * apiFetch: these are full-page navigations (`location.href = …`), because the
 * provider's consent screen has to be reached top-level.
 */
export const oauthStartUrl = (
  provider: AuthProvider,
  intent: "login" | "link" | "reauth",
  next: string,
): string => `/api/auth/oauth/${provider}/start?intent=${intent}&next=${encodeURIComponent(next)}`;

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
