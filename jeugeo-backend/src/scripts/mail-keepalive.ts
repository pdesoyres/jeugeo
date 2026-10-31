import { shutdown } from "@clevercloud/scribe";
import { getLogger } from "../lib/logger.ts";
import { mailEnabled, sendKeepaliveEmail } from "../mail/mailer.ts";

// Spend the SMTP key once, so the relay never retires it for lack of use. Brevo
// deactivates a key it has not seen for a while, and nothing guarantees a month
// with a sign-up in it — so this runs on a schedule (clevercloud/cron.json) and
// sends one message to ourselves (MAIL_KEEPALIVE_TO, else MAIL_FROM).
//
//   node --env-file=../.env.local src/scripts/mail-keepalive.ts
//
// Exits non-zero when nothing could be sent, so a failing run shows in the cron's
// logs rather than passing for a success until the key is gone.

const log = getLogger("mail-keepalive");

let code = 0;
if (!mailEnabled()) {
  log.warn("No SMTP relay configured, nothing to keep alive");
} else {
  try {
    await sendKeepaliveEmail();
  } catch (err) {
    log.error({ err }, "Keepalive e-mail failed");
    code = 1;
  }
}

await shutdown();
process.exit(code);
