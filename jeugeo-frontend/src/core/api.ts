// Thin client for our own /api. Sends the session cookie, parses JSON on success,
// and turns error responses into a typed ApiError carrying the backend's stable
// `code` (see jeugeo-backend/src/lib/http-error.ts).
//
// The code is the whole payload as far as a screen is concerned: what the visitor
// reads is looked up from it in core/errors.ts. The `message` that comes with it is
// the backend's English one — developer material, for the console.
import type {
  AuthMethodsPayload,
  AuthProvider,
  Game,
  LeaderboardEntry,
  Options,
  ProvidersPayload,
  Records,
  SessionPayload,
  SessionsPayload,
} from "./types.ts";

/** A refusal from our API: what it refused (`code`) and with which status. */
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

/**
 * The code an error response carries, or `unknown_error` when the body isn't one of
 * ours (a proxy's HTML 502, an empty answer) — treated as a general failure.
 */
async function readError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as Partial<{
    code: string;
    message: string;
  }> | null;
  return typeof body?.code === "string"
    ? new ApiError(res.status, body.code, body.message ?? body.code)
    : new ApiError(res.status, "unknown_error", `Unexpected ${res.status} answer`);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  throw await readError(res);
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
/**
 * Claim an address for the signed-in account — a legacy one attaching its first, or
 * one correcting the address it typed wrong. Either way an activation link goes out
 * and the account stays unverified until it is followed.
 */
export const apiSetEmail = (email: string): Promise<SessionPayload> =>
  apiFetch("/api/auth/email", jsonBody("POST", { email }));
/** Send the pending activation link again (throttled server-side). */
export const apiResendVerification = (): Promise<{ email: string }> =>
  apiFetch("/api/auth/email/resend", { method: "POST" });
/**
 * Ask for a password reset link. Succeeds whatever the address turns out to be: the
 * server tells nobody whether an account exists at it, so neither can this.
 */
export const apiForgotPassword = (email: string): Promise<void> =>
  apiFetch("/api/auth/password/forgot", jsonBody("POST", { email }));
/** Spend a reset link. The session, if there was one, is cleared along with it. */
export const apiResetPassword = (token: string, password: string): Promise<SessionPayload> =>
  apiFetch("/api/auth/password/reset", jsonBody("POST", { token, password }));
export const apiCreateProfile = (name: string): Promise<SessionPayload> =>
  apiFetch("/api/profiles", jsonBody("POST", { name }));
export const apiSelectProfile = (profileId: string): Promise<SessionPayload> =>
  apiFetch("/api/profiles/select", jsonBody("POST", { profileId }));
export const apiRenameProfile = (id: string, name: string): Promise<SessionPayload> =>
  apiFetch(`/api/profiles/${id}`, jsonBody("PATCH", { name }));
export const apiDeleteProfile = (id: string): Promise<SessionPayload> =>
  apiFetch(`/api/profiles/${id}`, { method: "DELETE" });
/**
 * Ask for the link that deletes this account. Nothing is destroyed yet: it mails the
 * address keying the account and answers it, which is what the screen says back.
 */
export const apiRequestAccountDeletion = (): Promise<{ email: string }> =>
  apiFetch("/api/account/deletion", { method: "POST" });
/**
 * Spend that link — the account, its profiles and all their games are gone. Answers
 * the session view: if this device was signed into the account, its cookie is cleared
 * along with it.
 */
export const apiConfirmAccountDeletion = (token: string): Promise<SessionPayload> =>
  apiFetch("/api/auth/account/delete", jsonBody("POST", { token }));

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
// ---- open sessions ----
// The devices this account is signed in on, and ending one of them. Both answer the
// whole list, so the screen refreshes in a single round-trip — same bargain as the
// sign-in methods above.
export const apiSessions = (): Promise<SessionsPayload> => apiFetch("/api/account/sessions");
/** End one session. Ending the current one signs this device out, cookie included. */
export const apiEndSession = (id: string): Promise<SessionsPayload> =>
  apiFetch(`/api/account/sessions/${id}`, { method: "DELETE" });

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
