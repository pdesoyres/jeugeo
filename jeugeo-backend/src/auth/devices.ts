import { z } from "zod";
import { unseal } from "./session-crypto.ts";
import { listSessionsForAccount } from "./sessions-repository.ts";

// What an open session looks like from the account screen: a device. The rows move
// in auth/sessions-repository.ts; this module decides what an account gets to see of
// its own sessions, and it is deliberately little — enough to recognise a device, not
// enough to be a log of where somebody has been.
//
// It exists because a revocable session is only half the feature: the other half is
// being able to look at the list and say "not that one, that isn't me". Which is also
// why the IP and the user agent are stored at all — and, being the only personal data
// these rows carry, why they are stored sealed (auth/session-crypto.ts).
//
// The browser and the platform are sent apart rather than joined into a sentence:
// what a visitor reads is French, and French copy lives in the frontend. A value
// nothing recognises is null, never a guess.

/** One open session, as its own account sees it. The token is not part of this. */
export const SessionDeviceSchema = z.object({
  id: z.string(),
  /** Whether this is the session asking — the row that must not read as a stranger. */
  current: z.boolean(),
  browser: z.string().nullable(),
  platform: z.string().nullable(),
  ip: z.string().nullable(),
  /** ISO dates. */
  lastSeenAt: z.string(),
  createdAt: z.string(),
});

export const SessionsResponseSchema = z.object({ sessions: z.array(SessionDeviceSchema) });

export type SessionDevice = z.infer<typeof SessionDeviceSchema>;
export type SessionsPayload = z.infer<typeof SessionsResponseSchema>;

/**
 * The account's open sessions: this device first, then most recently seen first —
 * so one that hasn't been seen for weeks is at the bottom, where it is exactly what
 * one is looking for.
 *
 * The rows already arrive in `lastSeenAt` order, and that is nearly the same list;
 * but a session is only refreshed once an hour, so the device asking can legitimately
 * read as older than another and sink below it. It is the one row the reader can place
 * without thinking — the fixed point everything else is judged against — so it is put
 * where it is expected rather than where its timestamp lands. The sort is stable, so
 * everything under it keeps the order the query gave.
 */
export async function listDevices(
  accountId: string,
  currentId: string | null,
): Promise<SessionsPayload> {
  const rows = await listSessionsForAccount(accountId);
  return {
    sessions: rows
      .map((row) => {
        const agent = describeAgent(unseal(row.userAgent));
        return {
          id: row.id,
          current: row.id === currentId,
          browser: agent.browser,
          platform: agent.platform,
          ip: unseal(row.ip),
          lastSeenAt: row.lastSeenAt.toISOString(),
          createdAt: row.createdAt.toISOString(),
        };
      })
      .toSorted((a, b) => Number(b.current) - Number(a.current)),
  };
}

/**
 * The browser and the system a user agent names, or nulls. A best-effort read of a
 * string nobody controls — enough to tell one's phone from one's laptop, which is the
 * whole job. Order matters: every Chromium browser claims to be Chrome and Safari,
 * and Chrome claims to be Safari, so the most specific claim is tested first.
 */
function describeAgent(ua: string | null): { browser: string | null; platform: string | null } {
  if (!ua) return { browser: null, platform: null };
  const browsers: [RegExp, string][] = [
    [/\bEdgi?A?\/|\bEdg\//, "Edge"],
    [/\bOPR\/|\bOpera\//, "Opera"],
    [/\bFirefox\/|\bFxiOS\//, "Firefox"],
    [/\bSamsungBrowser\//, "Samsung Internet"],
    [/\bChrome\/|\bCriOS\//, "Chrome"],
    [/\bSafari\//, "Safari"],
  ];
  const platforms: [RegExp, string][] = [
    [/\bAndroid\b/, "Android"],
    [/\biPhone\b|\biPad\b|\biPod\b/, "iOS"],
    [/\bWindows\b/, "Windows"],
    [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
    [/\bCrOS\b/, "ChromeOS"],
    [/\bLinux\b/, "Linux"],
  ];
  const match = (list: [RegExp, string][]) => list.find(([re]) => re.test(ua))?.[1] ?? null;
  return { browser: match(browsers), platform: match(platforms) };
}
