/**
 * News for all players, by email, such as about a new version.
 *
 * To send one, add it below and put it live. The server sends it once, soon after it starts, to every
 * player with a confirmed email who hasn't stopped these (see newsMail.ts), and its log says to how many.
 * Show it to the game's owner first, as an email can't be taken back:
 *
 *   npx tsx scripts/news-preview.mts > preview.html
 *
 * They are for news about the game, as the privacy policy says, and never for ads.
 */
export interface News {
  /** Its name in the log and the database. A new one for each: nothing is sent twice to the same people. */
  id: string;
  /** 'owner' sends it to whoever looks after the game only, to try it out ('everyone' can follow). */
  to: 'everyone' | 'owner';
  /**
   * The last day it may still go out (UTC), such as '2027-01-10', so that a new or restored database
   * never brings back old news. (More players than a day's share of emails take several days.)
   */
  until: string;
  subject: string;
  /** Paragraphs, and lists (their lines in an array). */
  body: readonly (string | readonly string[])[];
  button?: { text: string; url: string };
}

export const NEWS: readonly News[] = [];
