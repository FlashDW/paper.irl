import { colorToHex } from '../shared/grid.js';
import { TEAM_COLORS, type Team } from '../shared/protocol.js';
import type { Store } from './db.js';
import { esc } from './html.js';
import { unlinked, type Mail, type Mailer } from './mail.js';
import type { News, NewThing } from './news.js';

/**
 * Sends the news in news.ts by email, one player after the other: to everyone with a confirmed address
 * who hasn't stopped these. Who has had it is kept in the database, so a restart repeats or skips nobody.
 */
export interface NewsTimings {
  /** From one email to the next. */
  gapMs: number;
  /**
   * At most this many a day (UTC), and the rest on the next: Resend's free plan sends 100, and some are
   * needed for players who forgot their password.
   */
  perDay: number;
  /** After one couldn't be sent: try again after this long. */
  retryMs: number;
  /** An address that was refused this often is left out. */
  refusals: number;
}
export const NEWS_TIMINGS: NewsTimings = { gapMs: 500, perDay: 70, retryMs: 10 * 60_000, refusals: 3 };

/** Where the link that stops these leads, followed by the player's own secret (pages.ts has the page). */
export const STOP_PATH = '/stop-emails';

const DAY = 24 * 3600_000;
const players = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'player' : 'players'}`;

export class NewsMail {
  private timings: NewsTimings;
  private notBefore = 0;
  private busy = false;
  private closed = false;
  /** How often each email has been refused, by its key. */
  private refused = new Map<string, number>();

  constructor(
    private store: Store,
    private mailer: Mailer,
    private news: readonly News[],
    /** The website's address, for the pictures and the link that stops these. */
    private site: string,
    /** Whoever looks after the game. */
    private owners: () => { id: number }[],
    timings: Partial<NewsTimings> = {},
    private now: () => number = Date.now,
  ) {
    this.timings = { ...NEWS_TIMINGS, ...timings };
  }

  /** Sends what is due (called every little while). */
  async tick(): Promise<void> {
    if (this.busy) return; // (still at it)
    this.busy = true;
    try {
      for (const n of this.news) if (!(await this.send(n))) return; // (the next one waits for it)
    } finally {
      this.busy = false;
    }
  }

  /**
   * The server is stopping: the email on its way is the last one. (That it went out may not be noted any
   * more. It is tried again after the restart then, and its key keeps it from being sent twice.)
   */
  close() {
    this.closed = true;
  }

  /** Sends it to those who haven't had it yet: whether that is done. */
  private async send(n: News): Promise<boolean> {
    const { store } = this;
    const at = `news:${n.to}:${n.id}`;
    if (store.state(`${at}:done`) || this.now() >= Date.parse(n.until) + DAY) return true;
    // It is for those who have an account by now.
    let upTo = store.state(`${at}:up_to`);
    if (upTo === undefined) {
      store.setState(`${at}:up_to`, (upTo = store.newestPlayer()));
      console.log(`[news] ${n.id}: sending it to ${n.to === 'owner' ? 'whoever looks after the game' : players(store.newsReaders())}`);
    }
    for (;;) {
      if (this.closed || this.now() < this.notBefore) return false;
      const sent = store.state(`${at}:sent`) ?? 0;
      const p = this.next(n, store.state(`${at}:last`) ?? 0, upTo);
      if (!p) {
        store.setState(`${at}:done`, 1);
        console.log(`[news] ${n.id}: done, sent to ${players(sent)}`);
        return true;
      }
      const day = Math.floor(this.now() / DAY);
      const today = store.state('news_day') === day ? store.state('news_today')! : 0;
      if (today >= this.timings.perDay) {
        this.notBefore = (day + 1) * DAY;
        console.log(`[news] ${n.id}: sent to ${players(sent)} so far, and the rest get it tomorrow`);
        return false;
      }
      const key = `news/${n.to}/${n.id}/${p.id}`;
      try {
        await this.mailer({ ...newsMail(n, p, this.site, `${this.site}${STOP_PATH}/${store.newsLink(p.id)}`), key });
      } catch (e) {
        if (this.closed) return false;
        const times = (this.refused.get(key) ?? 0) + (wasRefused(e) ? 1 : 0);
        this.refused.set(key, times);
        // (Nobody's address goes into the log.)
        console.warn(`[news] ${n.id}: could not send one: ${(e as Error).message.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '…')}`);
        if (times < this.timings.refusals) {
          this.notBefore = this.now() + this.timings.retryMs;
          return false;
        }
        console.warn(`[news] ${n.id}: left a player out, as their address was refused ${times} times`);
        store.setState(`${at}:last`, p.id);
        continue;
      }
      if (this.closed) return false;
      store.setState(`${at}:last`, p.id);
      store.setState(`${at}:sent`, sent + 1);
      store.setState('news_day', day);
      store.setState('news_today', today + 1);
      await new Promise((r) => setTimeout(r, this.timings.gapMs));
    }
  }

  /** Who gets it next: players in the order they joined, from after `last`. */
  private next(n: News, last: number, upTo: number) {
    if (n.to === 'everyone') return this.store.nextNewsReader(last, upTo);
    const owners = this.owners().map((p) => p.id).filter((id) => id > last && id <= upTo);
    return owners
      .sort((a, b) => a - b)
      .map((id) => this.store.nextNewsReader(id - 1, id))
      .find((p) => p);
  }
}

/** The email (or its address) isn't taken, whenever it is sent; not a problem with the connection, the account at Resend or its limits. */
const wasRefused = (e: unknown) => {
  const status = (e as { status?: number }).status ?? 0;
  return status >= 400 && status < 500 && ![401, 403, 429].includes(status);
};

/** The squares next to what's new (site/email/, by scripts/link-pictures.mjs): their color, and the tint of the card around them. */
export const SQUARES = {
  name: ['#e53935', '#fdecec'],
  level: ['#ffb300', '#fff8e1'],
  bell: ['#141414', '#f4f4f3'],
  switch: ['#2e9d48', '#e6f4ea'],
  friends: ['#1e6fe5', '#eaf2fd'],
} as const;
export type Square = keyof typeof SQUARES;
/** Where the pictures of these emails are on the website. */
export const PICTURES = '/email';

const FONT = "font-family:Inter,-apple-system,system-ui,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const INK = '#141414';
const INK_2 = '#5c5c5c';
// (Long names break where they have to.)
const BREAK = 'word-break:break-word;overflow-wrap:anywhere';
const P = `margin:6px 4px 14px;font-size:16px;line-height:1.5;color:${INK_2};${BREAK}`;
const SMALL = `font-size:13px;line-height:1.5;color:${INK_2};${BREAK}`;
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/**
 * What a player gets: the news, which account it came for, and a link that stops these (`stop`). It looks
 * like the app: its top bar (with their own square), the map, cards with a square each, the black button.
 * Mail apps know less than browsers: hence the tables, and the styles on everything. Nothing that matters
 * is in a picture alone, as some don't show those.
 */
export function newsMail(n: News, to: { username: string; team: Team; email: string }, site: string, stop: string): Mail {
  const name = unlinked(to.username);
  const small = `${n.note ? `${n.note} ` : ''}You get news about paper.irl because this address is on your account, ${name}.`;
  const picture = (file: string, more: string) => `<img src="${esc(`${site}${PICTURES}/${file}`)}" ${more}>`;
  const paragraph = (text: string) => `<p style="${P}">${esc(text)}</p>`;
  const thing = (t: NewThing) => {
    const [color, tint] = SQUARES[t.square];
    return `<table ${TABLE} width="100%" style="margin:0 0 8px;background:${tint};border-radius:14px"><tr>
<td width="44" valign="top" style="padding:12px 0 12px 12px">${picture(`${t.square}.png`, `width="44" height="44" alt="" style="display:block;border-radius:12px;background:${color}"`)}</td>
<td style="padding:11px 14px 12px 13px"><p style="margin:0;font-size:16px;line-height:1.35;font-weight:600;color:${INK}">${esc(t.title)}</p>
<p style="margin:2px 0 0;font-size:14px;line-height:1.45;color:${INK_2}">${esc(t.text)}</p></td>
</tr></table>`;
  };
  const top = n.picture
    ? picture(n.picture.file, `width="520" alt="${esc(n.picture.shows)}" style="display:block;width:100%;height:auto;border-radius:22px 22px 0 0;font-size:14px;line-height:1.5;color:${INK_2}"`)
    : '';
  return {
    to: to.email,
    subject: n.subject,
    text: [
      n.title,
      `Hi ${name}, ${n.intro}`,
      ...n.body.map((part) => (typeof part === 'string' ? part : part.map((t) => `• ${t.title}: ${t.text}`).join('\n'))),
      n.button && `${n.button.text}: ${n.button.url}`,
      n.after,
      '— paper.irl',
      `${small}\nStop these emails: ${stop}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(n.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#eceae6;${FONT};color:${INK};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(n.preview)}${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>
<table ${TABLE} width="100%" style="background:#eceae6"><tr><td align="center" style="padding:20px 12px 32px;${FONT}">
<!--[if mso]><table ${TABLE} width="520"><tr><td><![endif]-->
<table ${TABLE} width="100%" style="max-width:520px;text-align:left">
<tr><td style="padding:0 4px 14px"><table ${TABLE} width="100%"><tr>
<td><a href="${esc(site)}" style="color:${INK};text-decoration:none">${picture('logo.png', 'width="42" height="42" alt="" style="vertical-align:middle;border-radius:10px;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.18)"')}<span style="padding-left:11px;font-size:22px;font-weight:700;letter-spacing:-.02em;vertical-align:middle">paper.irl</span></a></td>
<td width="36"><table ${TABLE} width="36"><tr><td width="36" height="36" align="center" aria-hidden="true" style="background:${colorToHex(TEAM_COLORS[to.team])};border-radius:10px;font-size:17px;line-height:36px;font-weight:700;color:${to.team === 'yellow' ? '#3a2e00' : '#fff'}">${esc(to.username[0].toUpperCase())}</td></tr></table></td>
</tr></table></td></tr>
<tr><td style="background:#fff;border-radius:22px">
${top && n.button ? `<a href="${esc(n.button.url)}" style="color:${INK_2};text-decoration:none">${top}</a>` : top}
<table ${TABLE} width="100%"><tr><td style="padding:24px 18px 22px">
<h1 style="margin:0 4px;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-.02em;color:${INK}">${esc(n.title)}</h1>
${paragraph(`Hi ${name}, ${n.intro}`)}
${n.body.map((part) => (typeof part === 'string' ? paragraph(part) : part.map(thing).join('\n'))).join('\n')}
${n.button ? `<table ${TABLE} width="100%" style="margin:16px 0 0"><tr><td align="center" style="background:${INK};border-radius:14px;mso-padding-alt:15px 18px"><a href="${esc(n.button.url)}" style="display:block;padding:15px 18px;font-size:17px;line-height:1.2;font-weight:600;color:#fff;text-decoration:none">${esc(n.button.text)}</a></td></tr></table>` : ''}
${n.after ? `<p style="margin:12px 4px 0;text-align:center;${SMALL}">${esc(n.after)}</p>` : ''}
</td></tr></table>
</td></tr>
<tr><td style="padding:18px 14px 0"><p style="margin:0;${SMALL}">${esc(small)}<br><a href="${esc(stop)}" style="color:${INK_2};font-weight:600">Stop these emails</a></p></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`,
    // The Unsubscribe button mail apps show next to the sender: tapping it sends what the page's button does.
    headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
