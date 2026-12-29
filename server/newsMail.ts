import type { Store } from './db.js';
import { inLang, wordsFor } from './lang.js';
import { unlinked, type Mail, type Mailer, type Reader } from './mail.js';
import { card, mailPage, paragraph } from './mailLook.js';
import type { News } from './news.js';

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

/** What a player gets: the news, which account it came for, and a link that stops these (`stop`). */
export function newsMail(news: News, to: Reader, site: string, stop: string): Mail {
  // All of it in their language, if the news has it.
  const own = to.lang === 'es' ? news.es : undefined;
  const lang = own ? to.lang : 'en';
  const t = wordsFor(lang);
  const n: News = {
    ...news,
    ...own,
    button: news.button && { ...news.button, text: own?.button ?? news.button.text },
    picture: news.picture && { ...news.picture, shows: own?.shows ?? news.picture.shows },
  };
  const name = unlinked(to.username);
  const hello = t('Hi {name}, {news}', { name, news: n.intro });
  const small = `${n.note ? `${n.note} ` : ''}${t('You get news about paper.irl because this address is on your account, {name}.', { name })}`;
  const link = { text: t('Stop these emails'), url: inLang(stop, lang) };
  return {
    to: to.email,
    subject: n.subject,
    text: [
      n.title,
      hello,
      ...n.body.map((part) => (typeof part === 'string' ? part : part.map((c) => `• ${c.title}: ${c.text}`).join('\n'))),
      n.button && `${n.button.text}: ${n.button.url}`,
      n.after,
      '— paper.irl',
      `${small}\n${link.text}: ${link.url}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: mailPage({
      ...n,
      site,
      reader: { ...to, lang },
      body: [paragraph(hello), ...n.body.map((part) => (typeof part === 'string' ? paragraph(part) : part.map((c) => card(site, c)).join('\n')))].join('\n'),
      small,
      link,
    }),
    // The Unsubscribe button mail apps show next to the sender: tapping it sends what the page's button does.
    headers: { 'List-Unsubscribe': `<${link.url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
