# CLAUDE.md

## Always verify after writing code

**After any change to source code, you MUST run formatting, typechecking, and
linting before considering the task complete.** This is not optional — run all
three every time, even for small edits, and fix everything they report.

```sh
pnpm format      # oxfmt — format the whole workspace
pnpm typecheck   # tsc across all packages (pnpm -r typecheck)
pnpm lint        # oxlint
```

Notes:

- Use `pnpm lint:fix` to auto-fix lint issues, then re-run `pnpm lint` to
  confirm nothing remains.
- Use `pnpm format:check` in CI-style checks; use `pnpm format` to apply.
- A change is only "done" once all three commands pass cleanly.

## Project layout

pnpm workspace monorepo (`type: module`):

- `jeugeo-backend` — Fastify service. In production it serves the built frontend
  and exposes the API under `/api` (health check at `/api/health`).
- `jeugeo-frontend` — Vite frontend (built via `pnpm build`). Home of the
  GéoQuizz game.

The game requires an account, and an account holds several **profiles** (family
style: one account, one player per profile). The e-mail is the account's unique
key; the profile name is unique across the whole base and is the identity shown
on the leaderboard. Games, records and the per-player options belong to the
**profile**, not to the account. A session is a row in `sessions`; the cookie holds
nothing but a signed token naming it — see **Holding the session**.

Accounts created before the e-mail migration still sign in with their old pseudo
(`users.login`) until they claim an e-mail on a blocking screen — the API refuses
game data with `email_required` until they do. Their pseudo became their first
profile. Once every account has claimed one, that login branch and the `login`
column can go.

### Proving the e-mail

**An address is the account's key only once someone has proved to read it.**
Claiming one — by signing up, or by a legacy account migrating — mails an
activation link and leaves `users.email_verified_at` null; `requireVerified` then
refuses with `403 email_unverified`, exactly as it refuses a legacy account with
`email_required`. So the sign-in ladder has five rungs, and `core/session.ts` holds
the single definition of it (`stage()` / `stagePath()`, which the shell gates routes
with and the pages navigate by): _login → email → verify → profile → ok_.

The API is laid out as that same ladder — one encapsulated Fastify child per rung
in `routes/api.ts`, each adding its guard once so no handler repeats it and nothing
can be registered at the wrong depth by accident:

| Rung          | Guard             | What lives there                                                                                                                         |
| ------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| public        | —                 | `/auth/{register,login,logout,session,providers,verify}`, `/auth/password/{forgot,reset}`, `/auth/account/delete`, the OAuth round-trips |
| authenticated | `requireAuth`     | `/auth/email(/resend)`, `/account/{methods,password,reauth,sessions,deletion}`, `DELETE /account`                                        |
| verified      | `requireVerified` | `/profiles` — create, select, rename, delete                                                                                             |
| playing       | `requireProfile`  | `/games`, `/records`, `/leaderboard`, `/options`                                                                                         |

**The profiles sit behind verification, and that is the point of the middle rung.**
A profile name is unique across the whole base and is the identity the leaderboard
shows, so letting an unproved address create six of them would turn sign-up into a
name-reservation service. Signing up already reserves one — inherent to creating the
account before proving it — but nothing has to multiply that. What deliberately
stays at the `requireAuth` rung is only what an account owes us _before_ it can get
anywhere: settling its e-mail, the sign-in methods (linking an IdP is the other way
of settling it, and `/account/confirm` reads `/account/methods` on the way), the open
sessions (who can get in and who is already in are the same question asked twice, and
neither waits on an address being proved), and leaving — nobody should have to prove
an address to stop existing (see **Leaving for good**: asking to be deleted lives
here, and the link that confirms it is public, since a mail is opened wherever it is
opened).

- **The account is created first, unverified.** It holds the address against
  `users_email_lower_idx` from that moment — the price of existing early enough to
  own a session, a profile and a pending link. The consequence is that a typo, or a
  stranger, reserves an address nobody proved; that is what `POST /auth/email`
  answers, by letting any account whose address is _unverified_ replace it — **behind
  a step-up**, like every other sensitive mutation of that rung. The address it names
  is about to become the account's key, and therefore its recovery channel, so a
  session on its own must not be able to write it: that would make an unlocked device
  (or an adopted legacy cookie, never fresh by design) a way of taking a legacy
  account over, pseudo and all. Linking an IdP — the other way of settling an unproved
  address — has always demanded it, and now the two agree.
- **The pseudo of a legacy account survives its claim.** It is retired only when
  the link is followed (`commitVerification`), so a mistyped address can never lock
  an account out of itself.
- **The token is a bearer credential**: 32 random bytes, only its sha256 stored,
  one row per account (asking for another link kills the previous one), **one hour**,
  single use, and bound to the address the account held when it went out. Following
  it grants **no session** — a forwarded mail must not be a way in. On the device
  that signed up the app simply re-probes its session; elsewhere the link lands on
  `/login?verified=1`. An expired link is never a dead end: signing in still works
  on an unverified account, which is how one gets back to the screen that mails
  another.
- **`POST /auth/email/resend` is rate limited** — the mail bucket, counted per
  account, answering `verification_throttled` (see **How much one may ask for**): the
  address is by definition not proved to be the asker's, so an unlimited button is a
  way of flooding someone else's inbox. Correcting the address shares that budget
  rather than one of its own, which is the point of there being a single mail bucket.
- **An IdP is never sent an activation link, and must not be.** The mail exists to
  prove someone reads the address; the provider has already proved exactly that, and
  we only ever accept an address it declares verified (`email_verified === true` for
  Google, the `verified` flag on GitHub's `/user/emails` — see `oauth-profiles.ts`,
  and `idp_email_missing` when neither holds). Mailing on top of that would cost a
  round-trip for no proof gained. Which is why linking Google/GitHub to an account
  whose address isn't verified **settles it outright**: the provider's address takes
  over and is marked proved, through the very branch that migrates a legacy account
  (`linkIdentityAndClaimEmail`), since in both cases nothing had vouched for what the
  account held.
- **Sending is all-or-nothing** (`config.mail`), and checked _before_ anything
  durable: with no relay configured, sign-up answers `503 mail_unavailable` rather
  than creating an account nobody could ever activate. A relay that fails _after_
  the account exists is only logged — the screen it lands on offers another link,
  which is the fix either way.

### Signing in

An account can be reached several ways, and each one is a row in `auth_methods`
— the password included (`provider = "password"`, `subject` = the account id,
`secret` = the scrypt hash). So an account may have no password at all (created
through Google or GitHub), or a password plus two identities. Consequences worth
keeping in mind:

- **An external identity is resolved by `(provider, subject)` and nothing else.**
  Both halves are immutable at the provider and never reassigned.
  `auth_methods.email` is display material and must never appear in an
  authentication `WHERE` clause. E-mail uniqueness stays on `users_email_lower_idx`.
- **An IdP sign-in never rewrites `accounts.email`.** It only refreshes the
  method's own `email` / `label`. That is what makes a changed address at the
  provider harmless: it can't be used to take over the key of another account.
  Unlinking a method doesn't clear `accounts.email` either — the e-mail is the
  account's key, not a property of the method that supplied it. **Password recovery
  is what makes that freezing cost something** — see **Forgetting the password**.
- **The last method can't be removed** (`409 last_auth_method`), which is the only
  thing preventing an account from being locked out of itself. Removing the very
  method the current session was opened with _is_ allowed: the session cookie is
  independent of it.
- **One e-mail, one account.** An IdP presenting an address that already belongs
  to another account is refused outright (`email_taken`) — never merged, never
  duplicated. And an identity already linked elsewhere is refused too
  (`identity_taken`): identities are never moved between accounts.
- **Step-up ("sudo").** `sessions.auth_at` is when the account last authenticated
  _on this device_. Past `AUTH_REAUTH_MAX_AGE_S`, anything sensitive (linking or
  removing a method, setting a first password, claiming or correcting the account's
  e-mail, asking for the link that deletes the account) answers `403 reauth_required`
  and the client routes to `/account/confirm`. It moves in
  exactly one place, `touchAuth`, so switching profile cannot reopen the window by
  accident — which it used to take a rule to prevent, back when the value rode in
  the cookie and every rewrite had to carry it over by hand.
  **`PUT /account/password` is the exception, and the reason the rule exists.**
  What a step-up buys is the proof that the hands on the keyboard own the account,
  and that form already asks for the current password — the very secret
  `/account/reauth` would ask for, on the screen one is already looking at. Demanding
  both would be typing it twice, and freshness would add nothing: the current password
  guards the change even while the window is open, which freshness never did. Being an
  authentication, it reopens that window (`touchAuth`) exactly as `/account/reauth`
  does. Setting a _first_ password has no current one to ask for, so that one is a
  step-up like the rest.
- An IdP must declare the e-mail **verified**, or the flow fails with
  `idp_email_missing`: that address is about to become an account key. Our own
  sign-up proves it with an activation link instead — see **Proving the e-mail**
  above.

Cookies, all `HttpOnly` + `SameSite=Lax` + `Path=/`: `__Host-session` (signed,
carries the session token and nothing else),
`__Host-oauth-flow` (signed, carries the intent of a round-trip),
`__Host-oauth-state-<provider>` and `__Host-oauth-verifier-<provider>` (the
plugin's CSRF state and PKCE verifier, cleared by the callback). **They all
require https — hitting the backend directly on `http://localhost:8080` makes
every one of them vanish in silence.** That is debugging trap number one; use the
Vite origin (`https://localhost:5173`), or set `COOKIE_SECURE=false`, which drops
both the `Secure` flag and the `__Host-` prefix everywhere at once.

### Holding the session

**A session is a row, and the cookie is a reference to it.** `sessions` holds the
account, the profile playing, `auth_at`, and when it was last seen; the cookie holds
a token — 32 random bytes, only their sha256 stored, exactly like the links that go
out by mail. That is what makes a session **revocable**: deleting the row signs that
device out wherever it is, which a self-contained cookie could never be made to do.

- **Resolved once per request.** `resolveSession` is an `onRequest` hook at the root
  of the API (`routes/api.ts`), and everything below — the guards included — reads
  `req.session`. Reading a cookie was free and could be done five times in a handler;
  reading a row is a query, so it happens once and is passed along. A route that opens
  or ends a session leaves the result there too, which is why `buildSessionPayload`
  takes the request rather than a state.
- **It slides, at most once an hour.** 30 days from the last sighting, row and cookie
  together, so a session in daily use never expires under its owner. Refreshing on
  every request would be a write per request for a value nothing reads to the second.
  Expired rows are swept when a session is created — the same trick the pending links
  use, and the reason the app still needs no cron.
- **It can be looked at, and closed.** `GET /account/sessions` and
  `DELETE /account/sessions/:id` are the "📱 Appareils" tab of `<gq-account>`
  (`auth/devices.ts` decides what an account sees of its own sessions). **This device
  is always the first line**, then the others by when they were last seen: the sliding
  refresh only happens once an hour, so the row the reader can place without thinking
  would otherwise drift under a device seen more recently. The delete is
  scoped by account _in the statement_, so another account's session and one that
  just expired are the same 404 — neither is a way of learning that an id exists. It
  is the one mutation of that file **without a step-up**: what it does is remove an
  access, so the worst a passer-by can do is sign the account out of its own devices,
  while the person it is for has just seen a stranger on the list. Ending the current
  session is allowed and _is_ a sign-out (the cookie goes with it); the screen offers
  no button for it, because signing out lives in the header.
- **What it knows about the device is encrypted.** The IP address and the user agent
  are sealed with AES-256-GCM (`auth/session-crypto.ts`); they exist only to be shown
  back to their own account on that screen, and are never matched or filtered on. A
  stolen dump therefore says nothing about where anyone lives. The key is derived from
  the secret, so it defends the database, not the server — anyone holding the
  environment holds the key. The browser and the platform travel apart
  (`{ browser, platform }`, either one null when nothing was recognised rather than
  guessed): the sentence they make is French copy, and that lives in the frontend.
- **Rotating that key** is what `SESSION_ENCRYPTION_KEYS` is for: `<id>:<secret>`,
  comma-separated, **the first one seals and every one of them opens**, and each
  stored value carries the id of the key that sealed it. So a rotation is: put the new
  key in front, deploy, wait out the sessions that used the old one (30 days at most),
  drop it. Dropping it early costs nothing worse than device lines reading as unknown
  — an unreadable value answers null, never an error. The key derived from
  `SESSION_SECRET` is always accepted last, under the id `s0`, which is what lets a
  deployment that has never configured any still read what it wrote.

**The cookies from before this existed are adopted, not refused.** Everyone in
production holds a self-contained cookie the day this deploys, so `session.ts` reads
the three old shapes one last time (`{ accountId, profileId, at }`, the multi-account
`{ ids, cur }`, and a bare account id), turns each into a real session carrying its
`at`, and hands back a token. Nobody is signed out by the deploy — the accounts still
owing us an e-mail included, since the screen that claims one sits behind `requireAuth`.
**What adoption is not is an authentication**: `at` is carried over exactly as the
cookie held it (0 in the older shapes, so never fresh), and claiming an address takes a
step-up like every other sensitive operation — so a legacy account proves it owns
itself, with its password or an IdP it links, before that address becomes its key.
Holding the cookie is not that proof, and the account that can produce neither stays
where it is: it owes us an address it cannot claim, which is the price of the same
mechanism refusing a stranger sitting at its device. (Its own reset link is no way out
either: **that flow demands a verified address it does not have**.) The token for
an adopted cookie is derived from the cookie (HMAC under `SESSION_SECRET`) rather than
drawn at random, so the handful of requests a browser fires at once converge on one
row instead of each opening a session.

That branch has a date, not a memo: past `DEADLINE` a legacy cookie is simply refused.
It is deliberately twice what it needs to be — nothing writes a legacy cookie any
more, so every one of them dies of its own 30-day `maxAge` within a month of the
deploy, and any presented later is one no browser could still hold. Until then it
concedes one thing: a legacy cookie in the wrong hands stays as unrevocable as it is
today, re-adopting itself even after a reset ended every session. That is exactly the
status quo it replaces, and exactly what deleting the block ends.

### Forgetting the password

`POST /auth/password/forgot` mails a link, `POST /auth/password/reset` spends it —
public, necessarily: whoever needs them cannot sign in. The token is the same kind
of bearer credential as the activation one, and is treated the same (32 random
bytes, only its sha256 stored, one row per account in `password_resets`, single
use, bound to the address it went to). **Thirty minutes**, half the activation
link's hour: this one opens the account rather than confirming an address, and it
is asked for by somebody sitting in front of their mailbox.

**Three conditions decide whether anything is sent, and none of them is ever
reported.** The form takes an e-mail address from an anonymous stranger, so
"there is an account here" is exactly what it must not answer:

- the address **belongs to an account**;
- that address is **verified**. A reset link is a way _into_ the account, so it
  only ever goes to a mailbox somebody proved to read. An account that never
  followed its activation link is not stranded — it has that link instead;
- the account **signs in with a password**. There is nothing to reset otherwise —
  and this is a guard, not a nicety: granting a _first_ password to whoever reads
  the mailbox is precisely what `POST /account/password` demands a step-up for.
  The condition is re-checked when the link is spent, so even a forged row cannot
  give a password to an IdP-only account.

All three answer `204` regardless, and the send is **detached** rather than awaited (an
answer that takes an SMTP round-trip longer when the account exists tells the same
story). Only spending a link can fail out loud: `reset_invalid` / `reset_expired`.

**How many links a mailbox can be made to receive is the mail bucket's business, and
this route is counted twice** — once against whoever is asking, and once against the
address typed into the form, before anything at all is looked up (see **How much one
may ask for**). That second count is what protects the mailbox against an asker who
changes address every request, and counting attempts rather than sends is what lets its
429 be said out loud without answering the question the `204` refuses to: it comes back
for an address that has an account here and for one that has none, alike.

**Spending a link mails the account to say its password changed.** That notice is
the counterweight to everything the mechanism concedes: a reset link turns control
of a mailbox into control of the account, and this is the only thing that reaches
the owner when the two are no longer the same person's. It grants nothing and asks
nothing — it points at `/password/forgot`, so the answer to "that wasn't me" is to
take the password straight back. Detached and never awaited, like the link itself:
the password _has_ changed, and a relay that hiccups must not turn a successful
reset into a failure. (`PUT`/`POST /account/password` do not send it — those are
guarded by the current password or a step-up, so the hands are already known to be
the owner's. Extending it there would cost nothing but noise.)

Spending one **ends every session of the account** — not just this device's — in the
same transaction as the new password, so the deed and the revocation commit together
or not at all (`commitReset`). That is the point of the whole flow rather than a
tidy-up: "that wasn't me" is answered by taking the password back, and it would
answer nothing if the device already signed in stayed signed in. The device asking
goes with the rest and gets the empty session, exactly like `/auth/logout`: following
a link proves control of a mailbox, not that the hands on this device are the
account's. The screen then lands on `/login?reset=1`,
where the new password gets its first use. The mail points at the _frontend_
(`/password/reset?token=…`), unlike the activation link which points at us —
following it is not the operation, typing a new password is — and `<gq-reset-password>`
lifts the token out of the URL and wipes it from the address bar on the way in.

**What this changes about the threat model above.** `accounts.email` used to be a
key and a lookup handle; it is now also a credential — control of that mailbox is
control of the account, which is the deal any password recovery makes. The IdP
interaction is worth stating plainly: because an IdP sign-in deliberately never
rewrites `accounts.email`, an account's key can be _stale_ with respect to the
provider (the address moved at Google, ours did not). That address stays the
recovery channel, so a mailbox that is later recycled or reassigned becomes a way
in. Nothing an attacker can trigger — every write to `accounts.email` needs a
session on that account — but the reason `email_verified` is demanded, the password
condition is not negotiable, and the change is announced by mail. What used to be
missing here — a thief keeping the session they already had, because a self-contained
cookie left nothing to revoke — is what **Holding the session** now answers, and the
reason it exists at all. The one gap left is the legacy cookies, until their deadline
passes.

### Leaving for good

Deleting an account erases it, its profiles, all their games, records and options,
every sign-in method and every session it was open on — the one thing here that
cannot be undone. So it takes **two keys**, and one of them is a mailbox:

- **asking** — `POST /account/deletion`, at the `requireAuth` rung, behind a step-up
  like every other sensitive operation there. It destroys nothing: it mails the
  address keying the account a link — the mail bucket, counted per account and
  answering `deletion_throttled` out loud, which it can afford to be since the asker is
  signed in and it is their own mailbox — and answers that address, which is what
  `<gq-account>`'s "🗑 Supprimer" tab says back;
- **confirming** — `POST /auth/account/delete`, public, spends the link. The token
  is the same bearer credential as the other two (32 random bytes, only its sha256
  stored, one row per account in `account_deletions`, single use, bound to the
  address it went to), and lives **thirty minutes**, like a reset link and for the
  same reason: it is asked for by somebody sitting in front of their mailbox.

Neither key is enough on its own, which is the point: a stranger on an unlocked
device holds a session and a step-up, and still cannot erase anything, while
whoever never asked for this has only to **ignore the mail** — the link expires by
itself. That is also why no notice goes out afterwards, unlike a password change:
the mail asking to confirm _is_ the notice, and it arrives while ignoring it is
still a complete defence.

**The link points at the frontend** (`/account/delete/confirm?token=…`), never at
us, and the endpoint that deletes is a `POST`: a `GET` that erased an account would
be fired by every link scanner that ever prefetched a message. `<gq-delete-account>`
lifts the token out of the URL and wipes it from the address bar on the way in, like
`<gq-reset-password>`, then asks once more and spells out what disappears. The
condition the link was granted on is re-checked when it is spent — the address must
still be the account's key, and still verified — so a link that waited in a mailbox
while the account moved on dies unspent. The row needs no clean-up: it hangs off the
account by a cascading foreign key, so it goes with what it deleted.

Spending one signs this device out only when the account deleted **is** the one it
was signed into (its sessions cascaded away with it anyway); a device signed in as
somebody else keeps its session, since following a link says nothing about whose
hands are on that keyboard. The screen lands on `/login?deleted=1`, or, still signed
in as another account, wherever the ladder says with the news in a toast.

**`DELETE /account` is what is left for an account with nothing proved** — a legacy
one that never claimed an address, or one whose claim is still waiting on a link. It
deletes on the spot, on the step-up alone, because there is no mailbox to confirm
through and being unable to prove an address must never mean being stuck with the
account. An account that _has_ proved its address is refused there
(`deletion_by_link`), and there is no way back down: a verified address can never
become unverified. No screen reaches that route today — the account page sits at the
top of the ladder, exactly as it did before the link existed — but the rung's rule
demands it exist.

### How much one may ask for

Everything above assumes an asker who is asking once. **Rate limiting is what makes
that assumption true**, and it lives in one place, `lib/rate-limit.ts`, built on
`@fastify/rate-limit` — used for what it is, a counter with a window and a store,
rather than for its global mode: "sensitive" is a property of an endpoint and nothing
else can tell. Four buckets, each a count over a window that is **entirely
configuration** (`RATE_LIMIT_*`, defaults in `config.ts`), and each declared route by
route with `...limited("mail")` in the route's options:

| Bucket        | Default   | What is in it                                                                                                                             |
| ------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `api`         | 600 / 1 m | The net under everything below `/api`, added as a hook at the root. Only a script meets it.                                               |
| `credentials` | 10 / 1 m  | A secret is checked or a mailed link is spent: `/auth/login`, `/account/reauth`, `PUT /account/password`, the OAuth pair, the three links |
| `mail`        | 5 / 15 m  | A message goes out: `/auth/register`, `/auth/email(/resend)`, `/auth/password/forgot`, `/account/deletion`                                |
| `account`     | 20 / 1 m  | The account or its profiles change: the methods, a session closed, `DELETE /account`, and the two profile routes that take a name         |

**The subject a request is counted against is the account when one is signed in, and
the IP address otherwise.** The account is the better key wherever there is one: it is
what an attacker is after and what a mail lands on, it survives a change of network,
and it doesn't make one household share a budget. The IP address is the fallback for
the public rungs, where there is nothing else to count. Which is what `req.session`
decides, resolved by the hook above all of this — so a bucket is an `onRequest` hook
and never earlier. **That fallback is worth exactly what `req.ip` is worth**, which is
why `server.ts` trusts `X-Forwarded-For` a counted number of hops (`TRUST_PROXY_HOPS`)
and never the whole chain: the chain starts with what the caller wrote, so trusting all
of it would let every request name its own bucket.

- **A bucket is shared by every route that opts into it**: one limiter, one store, so
  five ways of sending a mail cannot add up to five mail budgets. Asking for another
  activation link spends the same five as asking for a deletion link, deliberately.
  That is also why the buckets are built once in that module rather than declared as
  the plugin's own `config.rateLimit` per route, which gives every route a store of
  its own.
- **A 429 is an ordinary failure**: the uniform `{ status, code, message }` body,
  `retry-after` carrying the wait, and `rate_limited` as its code — which the frontend
  already had copy for. A route with a sentence of its own passes a code instead
  (`limited("mail", "verification_throttled")`), which is what keeps the two throttle
  messages that used to be raised by hand.
- **`/api/health` is the one route outside every bucket** (`...unlimited`): the
  platform reads it to decide whether the instance takes traffic, so a 429 there would
  not slow an abuser down, it would take the app out of rotation.
- **`RATE_LIMIT_ENABLED=false` lifts all four at once**, and is the only way any of
  them is bypassed. It is an allow list matching everybody — what the plugin checks
  before it touches a store.
- **Nothing here survives a restart, and nothing is shared between instances.** The
  store is an in-memory LRU, so scaling the app out divides every ceiling by the number
  of instances and a redeploy resets them. Acceptable for what these buckets defend —
  a mailbox and a password guess — and the fix, when it stops being, is the plugin's
  `redis` option and nothing else.

**The per-account cooldowns this replaced are gone** — the "one mail a minute" that
`email-verification.ts`, `password-reset.ts` and `account-deletion.ts` each read off
their own pending row. One ceiling over every message the app can be made to send is
both stricter and the only one that can be tuned without a deploy. What stays with the
flows is what belongs to their meaning rather than to their traffic: one pending link
per account, an hour on an activation link, thirty minutes on the other two.

**`/auth/password/forgot` is the one that needed thought**, because it must not answer
whether an account exists. It is counted twice: once by the bucket, against whoever is
asking, and once by the handler against **the address typed into the form** — the
mailbox a link would land in, and the only key a botnet cannot spread itself over
(`chargeMail`). That second count runs _before_ anything is looked up, and counting
attempts rather than sends is exactly what lets its 429 be said out loud: it comes back
for an address that has an account here and for one that has none, alike.

### What the page may load

The counterpart of the rate limits, aimed at the browser rather than at the API: a
**Content-Security-Policy** that starts from `default-src 'none'` and adds one line
per thing the frontend genuinely does. Everything it does not name — a worker, a
frame, a media file, an object — is refused without a word, because an unnamed
directive falls back to that `'none'`. `script-src 'self'` is the line that matters
(Vite emits exactly one `<script type="module" src=…>` and nothing else is inline, so
no nonce is needed and none is granted); the rest is depth: `base-uri 'none'`,
`form-action 'self'` — every submit here is a `fetch` — and `frame-ancestors 'none'`,
which is the clickjacking answer.

**It is written twice, and that is structural.** A policy governs the response that
carried it, so what protects the page is whatever served the _document_ — the backend
in production (`lib/csp.ts`, an `onSend` hook on the root instance, so the API's JSON
carries it too), and **Vite in dev** (`server.headers` in `jeugeo-frontend/vite.config.ts`),
where the backend only ever answers `/api`. The third-party origins are copied between
the two by hand, so a host added to `game/core/constants.ts` or to `index.html` has to be
added to both — the browser cancels the request otherwise, and says so in the console.

The origins are: `fonts.googleapis.com` (the stylesheet the document links) and
`fonts.gstatic.com` (the files it then fetches, hence no `'self'` — we ship no font),
`flagcdn.com` for the flag pictures, and `raw.githubusercontent.com` for every GeoJSON
the game loads.

**What dev cannot prove is exactly the inline rules.** Vite's HMR client injects inline
module scripts, dev CSS arrives as `<style>` elements pushed by that client, and the
error overlay builds its own — so the dev policy concedes `'unsafe-inline'` on
`script-src` and `style-src`, plus `ws:`/`wss:` on `connect-src` for the HMR socket. The
real policy grants neither, and `style-src-attr 'unsafe-inline'` is the one inline thing
it does allow: `style="…"` attributes are a directive of their own, and `<gq-stats>`
draws its bars by height while `index.html` hides the map's `<svg>` that way. Note what
this does _not_ cover — a `<style>` element, or a stylesheet built by script. The
components' own CSS crosses that line by being constructed stylesheets
(`adoptedStyleSheets`), which CSP does not police. So the only way to exercise the
policy the visitor meets is to load the built app from the backend
(`pnpm build && pnpm start`).

### Who holds state

**State is held by the pages and by the shell, and by nothing deeper.** A page
(`src/pages`) owns what its screen is about; `<gq-app>`, the shell above them,
owns what outlives a page (the session and the header). Every component below —
the game surface, the page-level pieces, the design system — declares reactive
`@property`s for what it draws and emits events for what it wants done. None of
them reads a module for state, and none reaches outside its own tree.

That rule is what the game flow is bent around: the engine announces (see
`engine/events.ts`), `<gq-play>` holds what was announced and hands it down, and
what the header shows travels one hop further up to the shell as `gq-stats` /
`gq-record`. Likewise a page that moved the session says so with
`gq-session-changed` and lets the shell re-read it, rather than refreshing the
header itself.

**`src/game` is a leaf.** Nothing in it imports a page or the shell — the arrows
only ever point out of it. What the whole app needs therefore lives _above_ it, in
`jeugeo-frontend/src`:

- `main.ts` — the entry, and the whole of the bootstrap: the design-system
  stylesheet, `game/game.ts`, and the shell's registration. Three imports.
- `core/` — the runtime everything sits on: the session, the router, the `/api`
  client, the account/profile/auth types plus what the header reads, `errors.ts`
  (the single French copy table, keyed by error code, and the rule saying where
  each failure is shown) and `validation.ts` (the API's own rules, restated so a
  mistake is named under its field before the round-trip).
- `lib/` — `dom.ts` and its `emit`, the one way a component speaks upward.
- `components/` — `<gq-app>`, the shell (router, session, header), and `<gq-hud>`,
  the header it owns. Nothing else: every other component belongs to a page or to
  the design system.

Those are the only things `src/game` may import (plus `design-system`). Its own
modules are layered:

- `game.ts` — the way in: what `main.ts` imports to have a game at all (its
  global stylesheet, and the sizing of the celebrations canvas, which lives
  outside the shell). Nothing else in the app names a module deeper than this
  one, bar the game surface `<gq-play>` draws and the data the menu reads.
- `core/` — the game's own runtime: its types, the tunables and data-source URLs,
  the mutable game `context`, and `copy.ts` — everything the game _says_ while it
  is being played, which is to `engine/` what `core/errors.ts` is to a failed
  round-trip. The engine decides what happened; that module decides how it is
  said, so a wording is changed in one place and the app's voice can be read
  without grepping three files. Numbers go in as arguments rather than being
  interpolated by the caller, because agreement is part of the wording ("1 essai"
  against "2 essais" is a French rule, not an engine one).
- `data/` — what content exists: the world data, continents, modes, and the
  capitals / cities / flags datasets (lazy-loaded and cached). `modes.ts` is the
  catalogue, and its keys are the app's spine — see **Naming a mode** below. The rivers are the
  exception: `rivers-world.ts` / `rivers-france.ts` are **generated** by
  `node scripts/build-rivers.mjs` and committed, because Natural Earth's river
  files carry no French names, split one river across several segments, and only
  cover France at 1:10m (~10 MB). Edit the curated lists in that script, re-run
  it, then `pnpm format` — never edit the generated modules by hand.
- `lib/` — helpers that touch no game state: `geo` (pure scoring + distance),
  `audio`, `fx`. Nothing here imports `context`, `session` or `api`.
- `engine/` — the game itself: the turn loops (`play`, `place`), the end flow,
  the d3 map + labels, and `events.ts`, its outbound channel. Game logic never
  touches a component, the DOM or any shared view state: it calls the setters in
  `events.ts`, which announce what changed to whoever is listening (in practice
  `<gq-play>`). `leaveGame()` is the other end — bumping `ctx.runToken` is what
  actually stops a game, since every deferred step checks it before firing.
- `components/` — the property-driven pieces of the game surface, and only those:
  `<gq-toolbar>`, `<gq-prompt>`, `<gq-recap>`, `<gq-gate>`. `<gq-play>` is what
  draws them.

The routed screens live outside it too, in `jeugeo-frontend/src/pages` — one file per
page, and the only components that know the router exists. `<gq-play>` is one of
them: the game is a page like any other, and the one that owns the cards drawn
over the map. Two layouts for the rest: `<gq-card>` centres a box for the short
focused screens, `<gq-page>` fills the overlay for the long ones — the mode menu
included, which stacks a card per mode group down its column. What several
pages share sits in `pages/components` (those two, plus `<gq-provider-buttons>`
and `<gq-mode-filter>`); what only one page draws stays in that page's own
`static styles`.

### Naming a mode

**Every mode key is hierarchical — `<groupe>/<mode>`.** The group says what is
being asked (`pays`, `capitales`, `drapeaux`, `frontieres`, `villes`, `mers`,
`fleuves`), the leaf says where and how hard (`europe`, `france-junior`). Both
halves are lowercase, unaccented slugs, because that key is the URL as well as the
value stored in `games.mode`.

That one convention is what the whole feature rests on: **a key with no slash is a
group**, and stands for every mode under it. So nothing outside `data/modes.ts`
needs the catalogue to reason about a key —

- `/play/capitales/europe` plays it, `/play/capitales` is the menu narrowed to
  that one card, `/play/capitales/atlantide` falls back to the card;
- `/stats/capitales` and `/leaderboard/capitales` narrow to the group. Stats
  filters client-side (a prefix test on keys it already holds); the leaderboard
  does it in SQL (`mode like 'capitales/%'`), which is all the _ranking_ knows
  about modes — what the backend holds of the catalogue itself is below;
- anything spanning several modes ranks on **efficiency** (% of each mode's max)
  rather than raw points — a 45-country continent and a 13-region France do not
  put the same score within reach. `!key.includes("/")` is that test.

`modes.ts` owns the rest: `MODE_GROUPS` (the order the menu draws its cards, the
icon, the instruction, the unit its tallies count), `MODES` keyed as above, and
the helpers screens read — `modeLabel` (the two halves joined, "Capitales —
Europe"), `modeTally`, `modesInGroup`, `scopeOf`. A group is named by what it
asks; a leaf by whatever tells it apart from its siblings, which is what lets
those two always join into a sentence.

**The backend holds the keys too, and only to bound what a game may claim.** A
finished game is scored in the browser and posted to `POST /games`, and those rows
are not the reporter's own business: `/leaderboard` and `/records` are a `max()`
over them across every profile, so an unchecked payload decides what everyone else
sees and nobody can outscore it back. `jeugeo-backend/src/games/modes.ts` is the
catalogue's spine copied over — the keys, and how many zones each one asks — and
the route checks a reported game against it: the mode has to exist, the game has to
be a size that mode plays (its count, plus half again, since several of those lists
are read off data that moves on its own), a zone is worth at most `BASE_POINTS`, and
the score has to be what the rounds add up to. It stays a client-computed score —
nothing here can tell a flawless game from a forged one — but a row can no longer
claim a mode nobody plays or a score no game could reach. **A mode added to
`data/modes.ts` has to be added there too**, or the games played on it answer `400`.

**Renaming a key is a data migration.** `games.mode` holds every game ever played;
`0004_hierarchical_modes.sql` is the hand-written backfill that carried the old
flat keys over, and the model for the next one. `0005_drop_dead_modes.sql` is its
tail: after `0004`, **a key with no slash cannot name a live mode**, so what is
left is a game played on a mode that no longer exists — invisible under every
filter, yet still weighing on the cross-mode efficiency ranking. Those are deleted
rather than folded into a live mode, which would credit its records with a game
never played on it.

`index.html` holds almost nothing on purpose: the celebrations canvas, and
`<gq-app>` with the map's `<svg>` inside it. The svg stays in **light DOM**
because d3 owns that subtree — the shell slots it into its `<main>`, which is
also what keeps `game/styles/map.css` able to reach it. Measure it with
`mapBox()` rather than looking its container up by selector.

### Where a value lives

**No rule in this app holds a value.** Every colour, radius, space, font size,
shadow, duration and z-index is a custom property, and they come in **three
levels**, each of which may only ever name the one below it:

| Level             | Where                                           | What it says                                                                                         |
| ----------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1 — **primitive** | `design-system/tokens/primitives.css`           | What a value _is_: `--gq-amber-500`, `--gq-space-4`, `--gq-radius-6`. Ramps and ladders, no meaning. |
| 2 — **semantic**  | `design-system/tokens/semantic.css`             | What it is _for_: `--gq-color-accent`, `--gq-space-md`, `--gq-radius-2xl`, `--gq-shadow-lg`.         |
| 3 — **component** | each component's `:host` (or `#map`, or `body`) | What _this_ component calls it: `--gq-button-primary-bg`, `--gq-card-padding`, `--gq-toggle-travel`. |

So there are three ways to re-dress the app, from broadest to narrowest: change a
ramp, change a role, change one component. **The direction is one-way** — a
component naming `--gq-amber-500` is a component a theme cannot re-point, which is
the whole reason the levels exist. Only levels 1 and 2 are global stylesheets;
level 3 rides on the host, and custom properties inherit through a shadow boundary,
which is what lets a component read the two files above without importing them.

Three consequences worth knowing:

- **A shared `css` fragment declares level 3 on `:host` too** — `fieldLook` puts
  the `--gq-field-*` block on whichever component includes it, `cardText` the
  `--gq-card-*-` text block on whichever screen does. The fragment is the only place
  that knows what those names are worth.
- **Interlocked geometry is derived, not restated.** `<gq-toggle>` computes its knob
  from the track's height and padding and its travel from the width, so widening the
  track keeps a round knob centred; `gq-tabs` pulls its underline up by
  `calc(var(--gq-border-width) * -1)` rather than by `-1px`; the cartouche's outer
  rule is its inner rule plus a hairline. A theme that changes one number must not
  have to solve for three.
- **A tone's washes are mixed from the tone.** `--gq-color-accent-wash` /
  `-halo` / `-glow` / `-ring` are `color-mix(… var(--gq-color-accent) …)`, so a new
  accent carries into every glow and tint by itself. Same for the shadows, which are
  built from `--gq-shadow-rgb` at a per-depth opacity.

Two things cannot be tokens, and both carry a comment saying so: the `theme-color`
meta in `index.html` (the browser reads it before any stylesheet loads — keep it
equal to `--gq-color-canvas`), and the celebration canvas, which paints particles
from JS — `game/lib/fx.ts` therefore resolves the tokens off the document root at
the moment a celebration starts, rather than holding a palette of its own.

**A theme dresses the app; it never rewrites what the app says.** The three levels
above are the whole of what a change of look may touch, plus the markup a look
genuinely needs — an icon beside a sentence, a row become a column. The sentence
itself is not the theme's to make: re-dressing the app must never be a reason for
a word of French to move, and two screens under two themes have to read the same
out loud. Which is why the copy has homes rather than being written where it
happens to be needed — `core/errors.ts` for everything the backend can refuse,
`game/core/copy.ts` for everything the game says while it is played — and why a
glyph inside a sentence is a bug rather than a shortcut. An emoji is a typeface
decision smuggled into a string: it is dressing, it belongs to the icon set, and
it is how 🎯 🎉 👏 came to be hard-coded in the turn loop. What a theme may decide
is whether a mark stands next to the words, which is markup and lives in the
component.

**Every component styles itself.** `src/design-system` holds what is low-level and
knows nothing of this game: the tokens + reset (a global stylesheet — custom
properties are what crosses a shadow boundary), `styles/base.ts` and
`styles/controls.ts` (shared `css` modules, the pattern `cartouche.ts` set), and
the primitives with behaviour of their own (`<gq-input>`, `<gq-combobox>`,
`<gq-message>`, `<gq-toast>`, `<gq-tabs>`, `<gq-toggle>`, `<gq-segmented>`, `<gq-spinner>`,
`<gq-loading>`), plus the two controls
everything clicks through: `<gq-button>` (looks like a button) and `<gq-link>` (looks like a link).
Both render an `<a>` the moment they are given an `href` and a `<button>`
otherwise — **anything that changes page takes an href**, never a `@click` that
calls `navigate()`. Their `part="control"` is how a screen with a look of its own
dresses them (`gq-button.tab::part(control) { … }`); the shared looks
(`variant="primary" | "tile" | "provider" | "destructive"`, and `<gq-link>`'s own)
live in the components. Leaving the app — the OAuth round-trip — needs `external`,
which sets `rel="external"` so the router lets the browser go.

**An href only becomes an `<a>` when it stays here.** A link is a navigation the
browser performs unasked and the router only ever intercepts its own origin, so a
control given an href that resolves off-site, or to anything but `http(s)`, draws
the inert `<button>` instead — `external` is what lifts the origin half of that,
being the deliberate "this one leaves". It costs the app nothing (every href it
writes is a path out of `paths`, `external` included: `oauthStartUrl` builds a
`/api/…` one), and it is the floor under the screens that build an href out of a
URL. `<gq-confirm>` is the only one, from `?next=`, and it has its own end of the
rule: **`safeNext` (core/router.ts) is the backend's `safeNext` restated** — a
same-origin path whose first segment is an allow-listed screen, refusing what
`startsWith("/")` waves through (`//evil.example`, a backslash, userinfo). The two
have to agree, since the same value is handed to the OAuth start route, which
sanitises it again on its side.

They are **form-associated** (`static formAssociated`), so `type="submit"` sends
the form they sit in through `internals.form.requestSubmit()`. The click is the
easy half; the Enter key is not, and `control.ts` handles it explicitly: a
form-associated element never counts as a form's "default button" (the spec picks
only among `<button type=submit>` / `<input type=submit|image>`), so without a
`keydown` listener **on the form** a two-field form would ignore Enter. That
listener calls `preventDefault()` before submitting — on a one-field form the
browser would otherwise submit by itself as well, and one keypress would send two.

Text fields are `<gq-input>`, and they are form-associated for the same kind of
reason: a native `<input>` _slotted_ into a component leaves its `<form>`, so
`form.elements.namedItem(...)` would answer null. Keeping the `<input>` inside the
component's own shadow root and declaring the component form-associated puts it
back in `form.elements` under its `name` — which is what `fieldValue(form, name)`
reads. It also owns the message about itself, which is the point of it existing.
**Every field takes a visible `label`**, drawn above it and bound to it: a
placeholder is not a label, it leaves as soon as one types and takes the question
with it. A hint that has to survive typing (`6 caractères minimum`) belongs in the
label too.

Picking one value out of a list too long to show at once is `<gq-combobox>`, and
it is an _editable_ combobox on purpose — the ARIA "combobox with list
autocomplete" pattern. The text field **is** the control, not a button standing
next to one: that is what lets one keyboard type to narrow, walk with the arrows,
take with Enter and give up with Escape, and what lets a reader hear the list
shrink. Hence `role="combobox"` on the `<input>`, `aria-expanded`, and
`aria-activedescendant` pointing at the walked option — the focus never leaves the
field, so nothing else can say where the arrows are. Its sections are options too:
`<gq-mode-filter>` gives it a section per mode group, and a group stands for
everything under it, so it has to be choosable — what tells the two apart is a
look and an `aria-label` spelling the whole path out ("Capitales — Europe"),
since "Europe" alone says nothing about which Europe it is.

### Saying what went wrong

The API answers every failure with the same body — `{ status, code, message }`,
raised by `apiError("email_taken")` from the one catalogue in
`jeugeo-backend/src/lib/http-error.ts`. The `message` is **English and
developer-facing**; the `code` is the payload. What a visitor reads is looked up
from that code in `core/errors.ts`, the only place in the app that holds French
copy for a failure (the OAuth round-trips report the same codes in a query string,
`?authError=<code>`, and land in the same table).

`reportFailure(err, blame)` then decides where it goes, and every form asks it:

- a failure a field can fix → under that field (`<gq-input error>`), which the
  screen names per code in its `FieldMap`, optionally with copy of its own;
- a failure about the form as a whole → a `<gq-message>` inside it;
- anything general — a 500, a lost network, a code nobody here knows — → a toast,
  through `toast()` / `toastError(err)`, which is also how the screens with no form
  at all (a game that could not be saved, an option that would not stick) speak up;
- a guard saying this device is no longer entitled to the screen it is on → **the
  screen the ladder demands**, not a message. `unauthorized`, `email_required`,
  `email_unverified` and `profile_required` are all of them a rung the server took
  back, so `resyncLadder()` (core/session.ts) re-reads the session and navigates to
  `stagePath()` — which, when the session is simply gone, _is_ the forced sign-out.
  The message is still toasted, because a screen changing under one's feet has to
  say why. `reauth_required` is deliberately not in that set, though it is a 403
  too: it asks for a step-up, and needs the very session a sign-out would lose.

**Nothing tells the app when any of this changes.** The mirror in `core/session.ts`
only knows what _this_ client did, so an account signed out, deleted or left
unproved elsewhere goes unnoticed for as long as nothing is asked of the server —
and a screen the visitor merely looks at asks for nothing at all (the header's
profile menu draws a list it already holds; picking the profile already playing
sends no request). The shell therefore asks on its own: `<gq-app>` re-probes the
session **on entering a route** and **when the tab comes back to the foreground**
(`focus` / `visibilitychange`), then re-checks the current route against the ladder.
Fire-and-forget on purpose — blocking every click on a round-trip would stall the
app for a demotion that almost never happened — and rate-limited to one probe a
second, so a resync and the navigation it causes ask once. That is also why
`<gq-profiles>` and `<gq-account>` no longer need to be the only pages paying for
the truth, though they still probe on entry: they draw the profile list itself.

A toast appears far from what the visitor was doing and leaves on its own, so
`<gq-toast>` follows what Clever Cloud's `<cc-toaster>` settled on: **one** live
region on the stack (`aria-live="polite"` + `aria-atomic="true"`, and nothing
inside it carrying a `role` of its own — an inner `role="alert"` in a live region
is what makes readers announce twice or not at all), the tone spoken before the
message (`Erreur` / `Succès`, since the colour only speaks to the eye), and a
countdown that stops while the toast is hovered or holds the focus — otherwise it
disappears mid-sentence and its close button can never be reached by keyboard.

What is left global under `game/styles` is the d3 map (d3 owns that DOM) and the
celebrations canvas.

### Saying that we are waiting

Every round-trip is a moment where the app knows something the visitor does not, and
the counterpart of the rule above decides where that is said. It turns on **what the
visitor was looking at when the wait began**:

- **an action** — a click, a submit → **on the control that started it**, through
  `loading` on `<gq-button>` / `<gq-link>` (see `design-system/components/control.ts`).
  It draws a `<gq-spinner>` beside its label and stops answering, since one click on
  "Créer le compte" must not become two accounts. **The label stays**: it is what says
  _what_ is being waited for, and `busy ? "…" : "Créer le compte"` threw that away;
- **a screen** — content asked for on the way in → **`<gq-loading>`, in the place the
  content will fill**. Which is why a list is drawn from `null` and not from an empty
  array: `<gq-message kind="empty">` says "aucun score enregistré", and saying that
  while the scores are merely still in flight is a lie the visitor acts on;
- **a save nobody is waiting for** — a game reaching `end.ts`, a record being read →
  **nothing at all**. The screen is already drawn and correct; only the failure speaks,
  through a toast.

Two rules keep the first two honest:

- **A screen holds _which_ round-trip is in flight, never merely that one is.** A
  spinner is an answer to a click, so it has to appear on the control that was clicked
  — `<gq-account>` alone draws a "Retirer" per sign-in method, a "Supprimer" per
  profile and a "Déconnecter" per device. Hence the `Job` union those pages carry
  (`` `unlink:${provider}` ``, `` `end-session:${id}` ``, `` `pick:${id}` ``) instead of a boolean, and hence `run()` in `<gq-account>` taking
  the job as its first argument: being the one door every mutation goes through, it is
  the one place that can know. **One at a time** — the control running says so, every
  other one stops answering, which is also what keeps a single field from ending up
  describing whichever call finished last.
- **`<gq-loading>` waits a quarter of a second before showing itself.** A round-trip
  answered in 80 ms would otherwise flash a spinner, and a flash reads as a glitch —
  worse than no feedback. It is an `animation-delay`, not a timer: the element exists
  for exactly the length of the wait, so CSS already knows what a timer would have to
  be told. A control does the opposite and shows its spinner at once — the click has to
  be acknowledged on the spot.

The header is the one place where neither shape fits: switching profile and signing out
both close the menu they were clicked in and end in a navigation, so the control that
was clicked is gone before the answer lands. `<gq-app>` passes `busy` to `<gq-hud>`, and
the profile chip — what survives both — carries the spinner in place of its caret.

`prefers-reduced-motion` cannot simply stop a spinner the way it stops the record pulse:
the movement is the whole of what it says. `<gq-spinner>` steps instead of sweeping.

## Common commands

```sh
pnpm db:up         # start the local Postgres (docker compose)
pnpm db:migrate    # apply DB migrations (drizzle-kit)
pnpm db:generate   # generate a migration after editing the schema
pnpm dev           # run backend + frontend concurrently
pnpm build         # build the frontend
pnpm start         # start the backend (serves the built frontend; migrates on boot)
```

In dev, Vite serves the frontend (port 5173) and proxies `/api` to the backend
(port 8080). The backend runs pending migrations at startup.

## Configuration

Env is loaded by mise from `.env` (committed, non-secret) and `.env.local`
(uncommitted secrets — see `.env.local.example`). Backend config is read via
`@clevercloud/reglage` in `jeugeo-backend/src/config.ts`.

**No dotenv file reaches production, and that takes one deliberate arrangement.**
Clever Cloud reads `mise.toml` at deploy time, so everything that file declares
applies to the deployed app too — and a value mise loads from a dotenv **overrides
the variable the platform already set** rather than filling in for a missing one.
A committed `.env` named by a committed `mise.toml` therefore _is_ production's
configuration, silently, and the add-on URI it shadows is only the first thing to
notice. So the loading lives in **`mise.local.toml`** (git-ignored, copied from
`mise.local.toml.example` — the whole of a dev's setup step) while `mise.toml`
declares nothing but `[tools]` and the deploy's `build` / `run` tasks. The dotenv files themselves are unchanged: `.env`
stays committed, because what it holds is now unambiguously local. What the
deployed app runs on is set on the application (`clever env set`), which is why
`LOG_LEVEL` and `CC_HEALTH_CHECK_PATH` are set there rather than being read off a
file that ships.

- `DATABASE_URL` — Postgres, and local only: production has none. The linked
  add-on injects `POSTGRESQL_ADDON_URI`, which `config.ts` reads first.
- `SESSION_SECRET` — signs the session cookie and the OAuth flow cookie, and is the
  last-resort key for what a session row knows about a device. Has a dev default;
  set it in prod. Changing it signs everyone out.
- `SESSION_ENCRYPTION_KEYS` — optional, `<id>:<secret>` comma-separated, newest
  first: the head encrypts the IP address and user agent stored with a session, the
  whole list decrypts. This is the rotation handle — see **Holding the session**. A
  malformed entry (no id, a dot in it, a secret under 16 characters, the reserved id
  `s0`) refuses to boot rather than quietly writing rows nobody can read back.
- `PUBLIC_BASE_URL` — the app's public origin. The two things that have to be
  absolute are built from it, because both are followed from outside the app: the
  OAuth `redirect_uri` (which providers compare character for character) and the
  activation links that go out by e-mail. Every other redirection is a relative
  path. Get it wrong and sign-up still "works" — the link in the mailbox just
  points nowhere.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID` /
  `GITHUB_CLIENT_SECRET` — a provider is enabled only when **both** halves are
  set, which `config.ts` is the single judge of. Without them the buttons don't
  appear and the routes answer `404 provider_disabled`, so the app runs fine with
  no credentials at all. Callback URLs are
  `<PUBLIC_BASE_URL>/api/auth/oauth/{google,github}/callback`; Google accepts
  several redirect URIs per client, GitHub only one (hence one OAuth app per
  environment). Scopes: `openid email profile` for Google (all non-sensitive, no
  verification review), `read:user user:email` for GitHub (the second is required —
  `GET /user` hides a private address).
- `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `MAIL_FROM` (+
  `MAIL_FROM_NAME`) — the relay the activation, reset and deletion links go through, Brevo in
  production (`smtp-relay.brevo.com:587`, STARTTLS; 465 would be implicit TLS).
  Enabled only when host, user, password and from are **all** set — and unlike the
  OAuth providers, this one is not optional: without it `POST /auth/register` and
  `POST /auth/email` answer `503 mail_unavailable`, so **no account can be created
  at all**. `MAIL_FROM` must be a sender validated at the relay, and the Brevo
  password is an SMTP key, never the account password. **The channel is encrypted
  or nothing is sent**: on 587 the STARTTLS upgrade is _required_ rather than
  opportunistic (`requireTLS`, floor at TLS 1.2 — see `mail/mailer.ts`), so a relay
  that does not offer it fails the send instead of handing whoever is on the path the
  SMTP key and then the links themselves, which are bearer credentials. A relay
  reachable only in the clear — a plaintext test one included — is therefore not
  usable here; point `SMTP_HOST` at one that speaks TLS.
- `AUTH_REAUTH_MAX_AGE_S` — how long an authentication stays fresh (default 900).
  Set it to `10` to exercise the step-up path in dev.
- `TRUST_PROXY_HOPS` — how many reverse proxies stand in front of the app (default
  `1`, the Clever Cloud edge). `X-Forwarded-For` is then read exactly that many hops
  deep, which is what makes `req.ip` the address the edge observed instead of the
  leftmost entry of a header the caller wrote — and `req.ip` is the rate-limit key of
  every anonymous request and the address a session row keeps about a device. `0` is
  "nothing in front of me": the socket address. Add one per extra proxy, and no more —
  every hop trusted is a hop that can forge the ones behind it. Dev needs nothing set,
  since Vite proxies `/api` without adding the header at all; note that hitting the
  backend **directly** on `localhost:8080` under the default `1` still lets the caller
  choose its own `req.ip`, which is what `0` is there for.
- `RATE_LIMIT_ENABLED` (default true) and the four buckets, each a `_MAX` over a
  `_WINDOW_S`: `RATE_LIMIT_API_*` (600 / 60), `RATE_LIMIT_CREDENTIALS_*` (10 / 60),
  `RATE_LIMIT_MAIL_*` (5 / 900), `RATE_LIMIT_ACCOUNT_*` (20 / 60). See **How much one
  may ask for**. Nothing has to be set; `RATE_LIMIT_ENABLED=false` lifts all four,
  which is what to reach for when a script keeps meeting a 429, and setting a `_MAX`
  to `1` is how to exercise one on purpose. Every value is logged at boot with its
  source (env or default), like the rest of the config.
- `COOKIE_SECURE` — `false` only for dev over plain http; it drops the `Secure`
  flag _and_ the `__Host-` prefix together. The fallback if the Google console
  refuses an https localhost redirect URI (then also drop `basicSsl()` from
  `jeugeo-frontend/vite.config.ts`).

The DB schema lives in `jeugeo-backend/src/db/schema.ts` (drizzle); migrations
are generated into `src/db/migrations` and applied at startup. Note the physical
table behind `accounts` is still named `users` (renaming it would make drizzle-kit
emit a destructive DROP/CREATE, and production migrates unattended at boot) —
only the TypeScript names carry the account/profile vocabulary. drizzle-kit only
generates DDL, so a migration needing a data backfill gets it hand-written into
the generated file, in the right order (see `0001` and `0003`) — or, when there is
no DDL at all, written by hand from nothing and added to `meta/_journal.json` with
a snapshot copied from the previous one (see `0004`, which renamed every mode key).

## Toolchain

- Node 26, pnpm 12 (pinned in `mise.toml`; `packageManager` in `package.json`).
- Formatter: oxfmt. Linter: oxlint. TypeScript: 7.x.

## Deployment (Clever Cloud)

Deployed as a single app on the **Linux runtime** + a PostgreSQL add-on. That
runtime implies nothing: it installs the tools `mise.toml` declares, then runs that
file's two tasks — `build` (`pnpm install --frozen-lockfile && pnpm build`, frontend →
`jeugeo-frontend/dist`) and `run` (`pnpm start`: the backend serves that dist and the
API on `0.0.0.0:8080`, and migrates on boot). So the Node and pnpm versions in
production are exactly the ones a dev runs, and changing them is an edit to that
file. Link the app with `clever link` to generate `.clever.json`.

**A push to GitHub deploys nothing.** The app is a git-push one, not linked to the
repository: `clever deploy` sends the committed `HEAD` (never the working tree) and
follows the build until the health check answers. Pushing to `origin` and deploying
are two separate gestures, so remember the second.

**Every value the deployed app reads is set on the application itself**, with
`clever env set` — nothing is inherited from a file in the repository (see
**Configuration**). That includes `CC_HEALTH_CHECK_PATH=/api/health`, which the
platform reads to decide whether an instance takes traffic, and `SESSION_SECRET`,
which must be a long random string. The database needs nothing: linking the add-on
injects `POSTGRESQL_ADDON_URI`, and `DATABASE_URL` is deliberately left unset in
production.

Set `PUBLIC_BASE_URL` to the production domain and the SMTP credentials
(`clever env set`) — without a relay nobody can create an account, and with the
wrong base URL every activation link points elsewhere. **Brevo deactivates an SMTP
key it has not seen used for a while**, and a quiet app may send nothing for weeks —
so `clevercloud/cron.json` runs `src/scripts/mail-keepalive.ts` on the 1st and the
15th, which sends one message to `MAIL_KEEPALIVE_TO` (default `MAIL_FROM` — set it
when the sender has no mailbox, or every run bounces). A real send, not a bare AUTH,
since only a delivered message is sure to count as use. The cron runs on every
instance of every app deployed from this repo. The four IdP provider
credentials are genuinely optional. Leave `COOKIE_SECURE` alone — the default
`true` is the right one everywhere but local http.

The rate-limit buckets need nothing set either, but their store is per-instance and
in memory: **scaling the app to several instances divides every ceiling by that
number** (see **How much one may ask for**). One instance is the assumption the
defaults are written for.

`TRUST_PROXY_HOPS` counts what sits between the client and this process, and the
default `1` _is_ that count here: the platform's edge, and nothing else. **Putting
anything in front of it — a CDN, another proxy — means adding a hop**, or `req.ip`
stops at that proxy's address and every anonymous caller lands in one bucket. Too high
is the worse mistake of the two, since a hop trusted for nothing is a hop whose header
anybody can write.
