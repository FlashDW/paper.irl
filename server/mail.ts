import type { Lang } from '../shared/i18n.js';
import type { Team } from '../shared/protocol.js';
import { inLang, wordsFor } from './lang.js';
import { card, mailPage, paragraph, type Card, type MailPage } from './mailLook.js';

/**
 * Sending email: links to confirm an address and to reset a forgotten password (and news to all players:
 * see newsMail.ts; and to whoever looks after the game, how it's going: see ownerMail.ts). On the live
 * site it goes through Resend (resend.com; RESEND_API_KEY and MAIL_FROM); in development emails are
 * written to the server's log instead. How they look: see mailLook.ts.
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

/** What players typed: mail apps make links of anything like an address, and these shouldn't be tapped. */
export const unlinked = (s: string) => s.replace(/\s+/g, ' ').replace(/[.:/@](?=\S)/g, '$&\u200b');

/** Who an email is for, and the language to write to them in (not given: English). */
export interface Reader {
  email: string;
  username: string;
  team: Team;
  lang?: Lang;
}

/** An email about their account, with one button. `site` is the website's address. */
function linkMail(
  to: Reader,
  site: string,
  m: Pick<MailPage, 'subject' | 'preview' | 'picture' | 'title' | 'after'> & { lines: string[]; button: { text: string; url: string }; more?: Card; small: string },
): Mail {
  const button = { ...m.button, url: inLang(m.button.url, to.lang) };
  return {
    to: to.email,
    subject: m.subject,
    text: [...m.lines, `${button.text}: ${button.url}`, m.after, m.more && `${m.more.title}: ${m.more.text}`, m.small, '— Paper.irl'].filter(Boolean).join('\n\n'),
    html: mailPage({ ...m, button, site, reader: to, body: m.lines.map(paragraph).join('\n'), more: m.more && card(site, m.more) }),
  };
}

/** `news`: whoever confirms their address gets news about the game too (newsMail.ts). */
export function confirmMail(to: Reader, site: string, url: string, news = false) {
  const t = wordsFor(to.lang);
  return linkMail(to, site, {
    subject: t('Confirm your email for Paper.irl'),
    preview: t('Then you can log in with it, and reset your password if you forget it.'),
    picture: { file: 'confirm.jpg', shows: t('A map where a check mark has just been drawn.') },
    title: t('Confirm your email'),
    lines: [t('Hi {name}, confirm this address to log in with it and to reset your password if you forget it.', { name: unlinked(to.username) })],
    button: { text: t('Confirm my email'), url },
    after: t('The link works for a day.'),
    more: news
      ? { square: 'bell', title: t('News about the game'), text: t('Now and then we also email you what’s new. Each of those emails has a link to stop them.') }
      : undefined,
    small: t('If you didn’t ask for this, ignore this email.'),
  });
}

/**
 * Someone asked to use this address for an account when it is already another account's: the
 * owner hears about it (the person asking is told the same as for any address, so nobody can
 * find out who plays by trying addresses).
 */
export function takenMail(to: Reader, site: string) {
  const t = wordsFor(to.lang);
  return linkMail(to, site, {
    subject: t('Your email and Paper.irl'),
    preview: t('This address already belongs to your account.'),
    title: t('You already have an account'),
    lines: [
      t('Someone asked to use this email address for a Paper.irl account, but it already belongs to your account, so nothing changed.'),
      t('If that was you, log in to your account instead. Forgot your password? Use “Forgot password?” on the Log in tab.'),
    ],
    button: { text: t('Go to Paper.irl'), url: site },
    small: t('If it wasn’t you, you can ignore this email.'),
  });
}

export function resetMail(to: Reader, site: string, url: string) {
  const t = wordsFor(to.lang);
  return linkMail(to, site, {
    subject: t('Reset your Paper.irl password'),
    preview: t('Choose a new one. The link works for an hour.'),
    picture: { file: 'password.jpg', shows: t('A map where a key has just been drawn.') },
    title: t('Reset your password'),
    lines: [t('Hi {name}, someone (hopefully you) asked to reset the password of your Paper.irl account.', { name: unlinked(to.username) })],
    button: { text: t('Choose a new password'), url },
    after: t('The link works for an hour.'),
    small: t('If you didn’t ask for this, ignore this email: your password stays as it is.'),
  });
}
