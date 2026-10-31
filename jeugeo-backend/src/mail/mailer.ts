import nodemailer, { type Transporter } from "nodemailer";
import { config, type MailConfig } from "../config.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";

// Sending mail, and the single place that knows how. The relay is an SMTP one
// (Brevo in production) configured as a whole or not at all — see config.ts: a
// server with no credentials has `config.mail === null`, and every route that
// would need to send refuses up front with `mail_unavailable` rather than creating
// something nobody can ever activate.
//
// Four messages exist: the activation link, the password reset link, the link that
// deletes an account, and the word that a password just changed. All are written
// here, in French, because they are the one piece of user-facing copy the backend
// owns — the frontend never sees them. A fifth goes to nobody but us: the keepalive
// that stops the relay from retiring a key it has not seen used (see
// scripts/mail-keepalive.ts).
//
// The first three ask for something; the last asks for nothing, which is the whole
// point of it. It is the only thing that reaches the account's owner when somebody
// else has taken the account's password — see auth/password-reset.ts.

const log = getLogger("mail");

let transporter: Transporter | null = null;

/** Whether this server can send at all. Check it *before* doing anything durable. */
export function mailEnabled(): boolean {
  return config.mail !== null;
}

/** Refuse an operation that has to send, on a server that can't. */
export function requireMail(): void {
  if (!mailEnabled()) throw apiError("mail_unavailable");
}

/**
 * The relay's settings, for the senders below. They are only ever reached on a
 * server that can send — every caller checks first — so this is the assertion that
 * says so, and it fails as the same refusal rather than as a null dereference.
 */
function mailSettings(): MailConfig {
  if (!config.mail) throw apiError("mail_unavailable");
  return config.mail;
}

/**
 * The SMTP transport, built once and kept: nodemailer pools nothing by default but
 * does reuse the connection, and rebuilding it per message would re-handshake TLS
 * every time. Port 587 is STARTTLS (`secure: false` — the upgrade happens after
 * EHLO), 465 is implicit TLS; anything else follows the same rule as 587.
 *
 * **The upgrade is demanded, never merely hoped for** (`requireTLS`). Left to
 * itself, a STARTTLS session only becomes encrypted if the relay advertises the
 * capability — so whoever sits on the path answers EHLO without it and is handed
 * the AUTH exchange (the relay's SMTP key, which sends mail as our validated
 * sender) and then every message body, links included. Those links are bearer
 * credentials: an intercepted reset link is the account, an intercepted deletion
 * link is the account erased. So a channel that cannot be encrypted sends nothing
 * at all — the connection simply fails, which the senders below already report as
 * any other refusal by the relay. `minVersion` pins the floor Node happens to
 * default to today, so no future default can quietly negotiate TLS 1.0 underneath us.
 */
function transport(): Transporter {
  const mail = mailSettings();
  transporter ??= nodemailer.createTransport({
    host: mail.host,
    port: mail.port,
    secure: mail.port === 465,
    requireTLS: true,
    tls: { minVersion: "TLSv1.2" },
    auth: { user: mail.user, pass: mail.password },
  });
  return transporter;
}

/**
 * Send the activation link to the address it proves. Throws when the relay refuses:
 * the callers decide whether that is fatal (nothing was created yet) or merely
 * reported (the account exists, and the screen it lands on can ask for another one).
 */
export async function sendVerificationEmail(to: string, link: string): Promise<void> {
  const mail = mailSettings();
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to,
    subject: "Confirmez votre adresse e-mail — GéoQuizz",
    text: verificationText(link),
    html: verificationHtml(link),
  });
  log.info({ to }, "Verification e-mail sent");
}

/**
 * Send a password reset link to the address the account is keyed by. Throws when the
 * relay refuses; the caller detaches this call precisely because nobody is told
 * whether it happened (see auth/password-reset.ts).
 */
export async function sendPasswordResetEmail(to: string, link: string): Promise<void> {
  const mail = mailSettings();
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to,
    subject: "Réinitialisez votre mot de passe — GéoQuizz",
    text: resetText(link),
    html: resetHtml(link),
  });
  log.info({ to }, "Password reset e-mail sent");
}

/**
 * Send the link that deletes the account, to the address keying it. Throws when the
 * relay refuses: nothing is destroyed until the link is followed, so the caller says
 * plainly that the mail did not go out rather than pretending one is on its way.
 *
 * This is also the notice — it lands in the owner's mailbox *before* anything is
 * erased, which is what makes "ignore this message" a complete answer to a request
 * they did not make.
 */
export async function sendAccountDeletionEmail(to: string, link: string): Promise<void> {
  const mail = mailSettings();
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to,
    subject: "Confirmez la suppression de votre compte — GéoQuizz",
    text: deletionText(link),
    html: deletionHtml(link),
  });
  log.info({ to }, "Account deletion e-mail sent");
}

/**
 * Tell the account that its password just changed. Carries no link to click and
 * grants nothing — it exists so that a change nobody at this address asked for is
 * *noticed*, which is the only defence left once somebody else holds the password.
 *
 * `recoverLink` points at the screen that mails a reset link, because that is the
 * one useful thing to do about it: take the password back.
 */
export async function sendPasswordChangedEmail(to: string, recoverLink: string): Promise<void> {
  const mail = mailSettings();
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to,
    subject: "Votre mot de passe a été modifié — GéoQuizz",
    text: passwordChangedText(recoverLink),
    html: passwordChangedHtml(recoverLink),
  });
  log.info({ to }, "Password change notice sent");
}

/**
 * Send a message to ourselves (MAIL_KEEPALIVE_TO, else the sender address), for no
 * reason but to have sent one.
 * Brevo deactivates an SMTP key it has not seen used for a while, and on a quiet
 * month this app may well send nothing — so a scheduled job spends the key on
 * purpose (scripts/mail-keepalive.ts). A real send rather than a bare AUTH: a
 * login is not guaranteed to count as use, a delivered message is.
 */
export async function sendKeepaliveEmail(): Promise<void> {
  const mail = mailSettings();
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to: mail.keepaliveTo,
    subject: "Keepalive SMTP — GéoQuizz",
    text: "Message automatique : garde la clé SMTP active. Rien à faire.",
  });
  log.info({ to: mail.keepaliveTo }, "Keepalive e-mail sent");
}

/** The plain-text part — the one that survives every client, so it says everything. */
function verificationText(link: string): string {
  return [
    "Bienvenue sur GéoQuizz !",
    "",
    "Confirmez votre adresse e-mail pour activer votre compte :",
    link,
    "",
    "Ce lien est valable une heure et ne peut servir qu'une fois. Passé ce délai,",
    "l'écran d'attente vous en enverra un nouveau.",
    "Si vous n'êtes à l'origine d'aucune inscription, ignorez ce message : sans ce",
    "clic, le compte reste inutilisable.",
  ].join("\n");
}

/**
 * The HTML part. Deliberately plain — inline styles only, no external stylesheet
 * and no image: mail clients strip the first and block the second, and the link
 * has to be readable (and clickable) whatever happens.
 */
function verificationHtml(link: string): string {
  const href = escapeHtml(link);
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.5;color:#0f2d36">
  <h1 style="font-size:20px;margin:0 0 16px">Bienvenue sur GéoQuizz&nbsp;!</h1>
  <p style="margin:0 0 24px">Confirmez votre adresse e-mail pour activer votre compte&nbsp;:</p>
  <p style="margin:0 0 24px">
    <a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0e7c86;color:#fff;text-decoration:none;font-weight:600">Confirmer mon adresse</a>
  </p>
  <p style="margin:0 0 8px;font-size:14px;color:#4a6a73">Ou copiez ce lien dans votre navigateur&nbsp;:</p>
  <p style="margin:0 0 24px;font-size:14px;word-break:break-all"><a href="${href}" style="color:#0e7c86">${href}</a></p>
  <p style="margin:0;font-size:14px;color:#4a6a73">
    Ce lien est valable <strong>une heure</strong> et ne peut servir qu'une fois&nbsp;;
    passé ce délai, l'écran d'attente vous en enverra un nouveau. Si vous n'êtes à
    l'origine d'aucune inscription, ignorez ce message&nbsp;: sans ce clic, le compte
    reste inutilisable.
  </p>
</div>`;
}

/**
 * The reset link, in plain text. It says what to do if the request came from someone
 * else — nothing — and why that is enough: the current password keeps working, and
 * the link dies on its own.
 */
function resetText(link: string): string {
  return [
    "Vous avez demandé à réinitialiser votre mot de passe GéoQuizz.",
    "",
    "Choisissez-en un nouveau ici :",
    link,
    "",
    "Ce lien est valable 30 minutes et ne peut servir qu'une fois.",
    "Si vous n'êtes à l'origine d'aucune demande, ignorez ce message : votre mot de",
    "passe actuel reste valable, et ce lien expirera tout seul.",
  ].join("\n");
}

/** The HTML part. Plain for the same reasons as the activation one above. */
function resetHtml(link: string): string {
  const href = escapeHtml(link);
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.5;color:#0f2d36">
  <h1 style="font-size:20px;margin:0 0 16px">Mot de passe oublié&nbsp;?</h1>
  <p style="margin:0 0 24px">Choisissez un nouveau mot de passe pour votre compte GéoQuizz&nbsp;:</p>
  <p style="margin:0 0 24px">
    <a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0e7c86;color:#fff;text-decoration:none;font-weight:600">Choisir un nouveau mot de passe</a>
  </p>
  <p style="margin:0 0 8px;font-size:14px;color:#4a6a73">Ou copiez ce lien dans votre navigateur&nbsp;:</p>
  <p style="margin:0 0 24px;font-size:14px;word-break:break-all"><a href="${href}" style="color:#0e7c86">${href}</a></p>
  <p style="margin:0;font-size:14px;color:#4a6a73">
    Ce lien est valable <strong>30 minutes</strong> et ne peut servir qu'une fois. Si
    vous n'êtes à l'origine d'aucune demande, ignorez ce message&nbsp;: votre mot de
    passe actuel reste valable, et ce lien expirera tout seul.
  </p>
</div>`;
}

/**
 * The deletion link, in plain text. It spells out what disappears — a family account
 * holds other people's games — and says that doing nothing is what cancels it, since
 * that is the whole answer for a reader who asked for none of this.
 */
function deletionText(link: string): string {
  return [
    "Vous avez demandé la suppression de votre compte GéoQuizz.",
    "",
    "Confirmez la suppression définitive ici :",
    link,
    "",
    "Seront effacés : le compte, tous ses profils, toutes leurs parties, leurs",
    "records et leurs options. Les scores disparaîtront du classement. Rien de tout",
    "cela ne peut être récupéré.",
    "",
    "Ce lien est valable 30 minutes et ne peut servir qu'une fois.",
    "Si vous n'êtes à l'origine d'aucune demande, ignorez ce message : rien ne sera",
    "supprimé, et ce lien expirera tout seul.",
  ].join("\n");
}

/** The HTML part. Plain for the same reasons as the two above. */
function deletionHtml(link: string): string {
  const href = escapeHtml(link);
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.5;color:#0f2d36">
  <h1 style="font-size:20px;margin:0 0 16px">Supprimer votre compte&nbsp;?</h1>
  <p style="margin:0 0 16px">Vous avez demandé la suppression de votre compte GéoQuizz.</p>
  <p style="margin:0 0 24px">Seront effacés&nbsp;: le compte, <strong>tous ses profils</strong> et
    <strong>toutes leurs parties</strong>, leurs records et leurs options. Les scores
    disparaîtront du classement. Rien de tout cela ne peut être récupéré.</p>
  <p style="margin:0 0 24px">
    <a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#a4232b;color:#fff;text-decoration:none;font-weight:600">Confirmer la suppression</a>
  </p>
  <p style="margin:0 0 8px;font-size:14px;color:#4a6a73">Ou copiez ce lien dans votre navigateur&nbsp;:</p>
  <p style="margin:0 0 24px;font-size:14px;word-break:break-all"><a href="${href}" style="color:#0e7c86">${href}</a></p>
  <p style="margin:0;font-size:14px;color:#4a6a73">
    Ce lien est valable <strong>30 minutes</strong> et ne peut servir qu'une fois. Si
    vous n'êtes à l'origine d'aucune demande, ignorez ce message&nbsp;: rien ne sera
    supprimé, et ce lien expirera tout seul.
  </p>
</div>`;
}

/**
 * The notice, in plain text. It leads with the fact and puts the reassurance second:
 * somebody who did ask for this stops reading at the first line, and somebody who
 * did not has to reach the second.
 */
function passwordChangedText(recoverLink: string): string {
  return [
    "Le mot de passe de votre compte GéoQuizz vient d'être modifié.",
    "",
    "Si vous êtes à l'origine de ce changement, il n'y a rien à faire.",
    "",
    "Sinon, quelqu'un d'autre a la main sur votre compte : reprenez-la tout de suite",
    "en choisissant un nouveau mot de passe.",
    recoverLink,
  ].join("\n");
}

/** The HTML part. Plain for the same reasons as the two above. */
function passwordChangedHtml(recoverLink: string): string {
  const href = escapeHtml(recoverLink);
  return `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.5;color:#0f2d36">
  <h1 style="font-size:20px;margin:0 0 16px">Votre mot de passe a été modifié</h1>
  <p style="margin:0 0 16px">Le mot de passe de votre compte GéoQuizz vient d'être modifié.</p>
  <p style="margin:0 0 24px">Si vous êtes à l'origine de ce changement, il n'y a rien à faire.</p>
  <p style="margin:0 0 16px">Sinon, quelqu'un d'autre a la main sur votre compte&nbsp;: reprenez-la tout de suite en choisissant un nouveau mot de passe.</p>
  <p style="margin:0 0 24px">
    <a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0e7c86;color:#fff;text-decoration:none;font-weight:600">Reprendre mon compte</a>
  </p>
  <p style="margin:0;font-size:14px;word-break:break-all"><a href="${href}" style="color:#0e7c86">${href}</a></p>
</div>`;
}

/** The link is ours, but it ends up inside an attribute: escape it all the same. */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
