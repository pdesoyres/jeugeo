import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../config.ts";
import { apiError } from "../lib/http-error.ts";
import { getLogger } from "../lib/logger.ts";

// Sending mail, and the single place that knows how. The relay is an SMTP one
// (Brevo in production) configured as a whole or not at all — see config.ts: a
// server with no credentials has `config.mail === null`, and every route that
// would need to send refuses up front with `mail_unavailable` rather than creating
// something nobody can ever activate.
//
// Only one kind of message exists so far: the activation link. It is written here,
// in French, because it is the one piece of user-facing copy the backend owns — the
// frontend never sees it.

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
 * The SMTP transport, built once and kept: nodemailer pools nothing by default but
 * does reuse the connection, and rebuilding it per message would re-handshake TLS
 * every time. Port 587 is STARTTLS (`secure: false` — the upgrade happens after
 * EHLO), 465 is implicit TLS; anything else follows the same rule as 587.
 */
function transport(): Transporter {
  const mail = config.mail!;
  transporter ??= nodemailer.createTransport({
    host: mail.host,
    port: mail.port,
    secure: mail.port === 465,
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
  const mail = config.mail!;
  await transport().sendMail({
    from: { name: mail.fromName, address: mail.from },
    to,
    subject: "Confirmez votre adresse e-mail — GéoQuizz",
    text: verificationText(link),
    html: verificationHtml(link),
  });
  log.info({ to }, "Verification e-mail sent");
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

/** The link is ours, but it ends up inside an attribute: escape it all the same. */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
