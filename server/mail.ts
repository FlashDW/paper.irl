import { esc } from './html.js';

/**
 * Sending email: links to confirm an address and to reset a forgotten password (and news to all players:
 * see newsMail.ts; and to whoever looks after the game, how it's going: see ownerMail.ts). On the live
 * site it goes through Resend (resend.com; RESEND_API_KEY and MAIL_FROM); in development emails are
 * written to the server's log instead.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** More of the email's own headers, such as for a mail app's Unsubscribe button. */
  headers?: Record<string, string>;
  /** Resend sends only one email with the same key in a day, however often it is asked to. */
  key?: string;
}
export type Mailer = (mail: Mail) => Promise<void>;

/**
 * Sends through Resend's API (an HTTPS request: hosts that block email ports still allow it). An error
 * has the `status` of its answer, if there was one.
 */
export function resendMailer(apiKey: string, from: string): Mailer {
  return async (m) => {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...(m.key && { 'idempotency-key': m.key }) },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: m.headers }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return;
    const why = (await r.text().catch(() => '')).slice(0, 300);
    throw Object.assign(new Error(`Resend: HTTP ${r.status} ${why}`), { status: r.status });
  };
}

/** Development: the email goes to the server's log (with its link), not to anyone. */
export const logMailer: Mailer = async (m) => {
  console.log(`[mail] to ${m.to}: ${m.subject}\n${m.text}\n`);
};

/** How our emails look: a white card with what they say (HTML) in it. */
export const mailCard = (body: string) => `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f3f0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111">
<div style="max-width:460px;margin:0 auto;background:#fff;border-radius:14px;padding:28px">
<p style="margin:0 0 18px;font-weight:700;font-size:18px">paper.irl</p>
${body}
</div></body></html>`;

/** A link that looks like a button. */
export const mailButton = (text: string, url: string) =>
  `<p style="margin:22px 0"><a href="${esc(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${esc(text)}</a></p>`;

/** What players typed: mail apps make links of anything like an address, and these shouldn't be tapped. */
export const unlinked = (s: string) => s.replace(/\s+/g, ' ').replace(/[.:/@](?=\S)/g, '$&\u200b');

/** An email with one button: a few lines of text, then the link. */
function linkMail(to: string, subject: string, lines: string[], button: string, url: string, after: string): Mail {
  const text = `${lines.join('\n\n')}\n\n${button}: ${url}\n\n${after}\n\n— paper.irl`;
  const html = mailCard(`${lines.map((l) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5">${esc(l)}</p>`).join('')}
${mailButton(button, url)}
<p style="margin:0;font-size:13px;line-height:1.5;color:#666">${esc(after)}</p>`);
  return { to, subject, text, html };
}

/** `news`: whoever confirms their address gets news about the game too (newsMail.ts). */
export const confirmMail = (to: string, username: string, url: string, news = false) =>
  linkMail(
    to,
    'Confirm your email for paper.irl',
    [
      `Hi ${username}, confirm this address to log in with it and to reset your password if you forget it.`,
      ...(news ? ["Now and then we also email news about the game, such as what's in a new version. Each of those emails has a link to stop them."] : []),
    ],
    'Confirm my email',
    url,
    "The link works for a day. If you didn't ask for this, ignore this email.",
  );

/**
 * Someone asked to use this address for an account when it is already another account's: the
 * owner hears about it (the person asking is told the same as for any address, so nobody can
 * find out who plays by trying addresses).
 */
export const takenMail = (to: string, url: string) =>
  linkMail(
    to,
    'Your email and paper.irl',
    [
      'Someone asked to use this email address for a paper.irl account, but it already belongs to your account, so nothing changed.',
      "If that was you, log in to your account instead. Forgot your password? Use \"Forgot password?\" on the Log in tab.",
    ],
    'Go to paper.irl',
    url,
    "If it wasn't you, you can ignore this email.",
  );

export const resetMail = (to: string, username: string, url: string) =>
  linkMail(
    to,
    'Reset your paper.irl password',
    [`Hi ${username}, someone (hopefully you) asked to reset the password of your paper.irl account.`],
    'Choose a new password',
    url,
    "The link works for an hour. If you didn't ask for this, ignore this email: your password stays as it is.",
  );
