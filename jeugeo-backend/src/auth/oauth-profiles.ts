import oauth2, { type ProviderConfiguration } from "@fastify/oauth2";
import type { IdpProvider } from "./methods.ts";

// The package's canned provider endpoints hang off its named export, not off the
// plugin function the default import gives (they are the same object at runtime,
// but only the former carries them in the types).
const { GITHUB_CONFIGURATION, GOOGLE_CONFIGURATION } = oauth2.fastifyOauth2;

// What each identity provider is, and how to read a profile out of it. No Fastify
// and no database here on purpose: this module is the whole provider-specific
// surface of the feature, so adding one is a matter of adding a descriptor.
//
// The profile is fetched by hand rather than by verifying Google's id_token: the
// token came back over a TLS back-channel we initiated ourselves, so checking a
// signature adds nothing, and both providers then share a single code path.

/** How long we wait on a provider's API before giving up on the whole flow. */
const PROFILE_TIMEOUT_MS = 5000;

/** What we keep of an external profile. */
export interface IdpProfile {
  /** The provider's immutable identifier — the half of the identity key we store. */
  subject: string;
  /**
   * The provider's e-mail, *only* when the provider says it is verified; null
   * otherwise. This becomes the account's key on sign-up, so an unverified address
   * would let someone claim a key they don't own.
   */
  email: string | null;
  /** Display material: a handle, or the e-mail. Never used to resolve anything. */
  label: string | null;
}

export interface ProviderDescriptor {
  /**
   * The name the plugin instance is registered under, and thus the Fastify
   * decorator. Its type augmentation only accepts `oauth2` + an uppercase letter,
   * so this has to be a literal — an interpolated string loses the type.
   */
  decorator: "oauth2Google" | "oauth2Github";
  scope: string[];
  auth: ProviderConfiguration;
  /** PKCE method, or undefined when the provider doesn't support it. */
  pkce?: "S256";
  callbackUriParams?: Record<string, string>;
  /** Human name, for the log lines and nothing else. */
  label: string;
  fetchProfile(accessToken: string): Promise<IdpProfile>;
}

/** A provider's API answered something we can't use: the flow fails as a whole. */
class ProfileError extends Error {}

async function getJson(url: string, token: string, extraHeaders: Record<string, string> = {}) {
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, ...extraHeaders },
    signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
  });
  if (!res.ok) throw new ProfileError(`${url} answered ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

const GITHUB_HEADERS = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
  "user-agent": "jeugeo",
};

interface GithubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

export const PROVIDERS: Record<IdpProvider, ProviderDescriptor> = {
  google: {
    decorator: "oauth2Google",
    label: "Google",
    // openid gives the immutable `sub`, email gives the address and its verified
    // flag, profile only gives a display name. All three are non-sensitive scopes,
    // so the app needs no verification review.
    scope: ["openid", "email", "profile"],
    auth: GOOGLE_CONFIGURATION,
    pkce: "S256",
    // Without this, Google silently reuses the only signed-in account, which makes
    // linking a second Google identity (and testing any of this) impossible.
    callbackUriParams: { prompt: "select_account" },
    async fetchProfile(accessToken) {
      const me = await getJson("https://openidconnect.googleapis.com/v1/userinfo", accessToken);
      const sub = typeof me.sub === "string" ? me.sub : null;
      if (!sub) throw new ProfileError("Google returned no sub");
      const email = typeof me.email === "string" ? me.email : null;
      const name = typeof me.name === "string" ? me.name : null;
      return {
        subject: sub,
        email: me.email_verified === true ? email : null,
        label: email ?? name,
      };
    },
  },
  github: {
    decorator: "oauth2Github",
    label: "GitHub",
    // read:user for the numeric id, user:email because GET /user hides a private
    // address — without it half of GitHub's users would have no usable e-mail.
    scope: ["read:user", "user:email"],
    auth: GITHUB_CONFIGURATION,
    // GitHub OAuth Apps do not support PKCE. The state cookie is the whole CSRF
    // defence here; the asymmetry with Google is deliberate, not an oversight.
    async fetchProfile(accessToken) {
      const me = await getJson("https://api.github.com/user", accessToken, GITHUB_HEADERS);
      // The numeric id is the immutable subject; `login` is renameable, so it is
      // display material only and must never be part of the identity key.
      const id = typeof me.id === "number" ? String(me.id) : null;
      if (!id) throw new ProfileError("GitHub returned no id");

      const emails = (await getJson(
        "https://api.github.com/user/emails",
        accessToken,
        GITHUB_HEADERS,
      )) as unknown as GithubEmail[];
      const verified = Array.isArray(emails) ? emails.filter((e) => e.verified) : [];
      const chosen = verified.find((e) => e.primary) ?? verified[0];

      return {
        subject: id,
        email: chosen?.email ?? null,
        label: typeof me.login === "string" ? me.login : null,
      };
    },
  },
};
