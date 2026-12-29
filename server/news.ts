import type { Card } from './mailLook.js';

/**
 * News for all players, by email, such as about a new version.
 *
 * To send one, add it below and put it live. The server sends it once, soon after it starts, to every
 * player with a confirmed email who hasn't stopped these (see newsMail.ts), and its log says to how many.
 * Show it to the game's owner first, as an email can't be taken back:
 *
 *   npx tsx scripts/mail-preview.mts > preview.html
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
  /** What mail apps show after the subject, in their list of emails. */
  preview: string;
  /** Across the top: a file in site/email/ (scripts/link-pictures.mjs draws a version's), and what it shows. */
  picture?: { file: string; shows: string };
  title: string;
  /** What comes after “Hi <name>,” (or “Hola, <name>:”) on the same line, so it begins with a small letter. */
  intro: string;
  /** The rest: paragraphs, and what's new (a card for each thing). */
  body: readonly (string | readonly Card[])[];
  button?: { text: string; url: string };
  /** A line under the button. */
  after?: string;
  /** Goes before the small print, which says why they get it and has the link to stop these. */
  note?: string;
  /** All of its words in Spanish, for those who have the game in it (not given: they get it in English). */
  es?: InSpanish;
}
type InSpanish = Pick<News, 'subject' | 'preview' | 'title' | 'intro' | 'body' | 'after' | 'note'> & { shows?: string; button?: string };

export const NEWS: readonly News[] = [
  {
    id: 'version-1.3',
    to: 'everyone',
    until: '2027-01-10',
    subject: 'paper.irl 1.3 is out',
    preview: 'Change your username, see everyone’s level, and invite friends with a page of your own.',
    picture: { file: '1.3.jpg', shows: 'A map where “1.3” has just been drawn in the teams’ colors.' },
    title: 'What’s new in 1.3',
    intro: 'there’s a new version of paper.irl on the App Store.',
    body: [
      [
        { square: 'name', title: 'Change your username', text: 'In your profile, up to twice a day.' },
        { square: 'level', title: 'Levels on the leaderboard', text: 'See what level everyone is, right next to their name.' },
        { square: 'bell', title: 'Know when drawing stops', text: 'Get a notification if it stops by itself, like when the app gets closed.' },
        { square: 'switch', title: 'Choose your notifications', text: 'Turn each one on or off with a switch in your profile.' },
        { square: 'friends', title: 'Your own invite page', text: 'Invite friends with a page in your team’s color.' },
      ],
    ],
    button: { text: 'Update paper.irl', url: 'https://apps.apple.com/app/paper-irl/id6850892519' },
    after: 'Your iPhone may have updated it already.',
    note: 'This is the first email like this.',
  },
];
