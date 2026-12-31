import type { SharedKey } from './es.js';
import type { Translate } from './i18n.js';
import { TEAMS, TEAM_NAMES, type Team } from './protocol.js';

/**
 * What a player can get alerts about, each turned on by itself: another team taking their land,
 * their streak about to end, and friend requests. And for whoever looks after the game: someone making
 * an account.
 */
export type AlertKind = 'land' | 'streak' | 'friend' | 'joined';
export const ALERT_KINDS: AlertKind[] = ['land', 'streak', 'friend', 'joined'];
/** Only whoever looks after the game gets these, and sees their switch. */
export const OWNER_ALERTS: AlertKind[] = ['joined'];

/** Land another team took from a player since their last alert (GET /api/alerts/last). */
export interface LandAlert {
  /** When the player was told. */
  at: number;
  /** How many pixels each team took. */
  taken: Partial<Record<Team, number>>;
  /** A cell in the middle of the biggest piece taken at once: where the map goes to show it. */
  x: number;
  y: number;
}

/** "Red took 312 of your pixels", or "Red and Blue took…": the team that took most first. */
export function takenText(taken: LandAlert['taken'], t: Translate<SharedKey>): string {
  const who = TEAMS.filter((team) => taken[team]).sort((a, b) => taken[b]! - taken[a]!);
  const teams = listText(who.map((team) => t(TEAM_NAMES[team])), t) || t('Another team');
  return t('{teams} {k|took|took} {n} of your pixels', { teams, k: who.length || 1, n: who.reduce((sum, team) => sum + taken[team]!, 0) });
}

/** "Red", "Red and Blue", "Red, Blue and Green". */
export const listText = (words: string[], t: Translate<SharedKey>): string =>
  words.length > 1 ? t('{list} and {last}', { list: words.slice(0, -1).join(', '), last: words.at(-1)! }) : (words[0] ?? '');

/** The reminder on the evening of a day without drawing, `days` being the streak it would end. */
export const streakEndText = (days: number, t: Translate<SharedKey>) => ({
  title: t('Your {days}-day streak ends at midnight', { days }),
  body: t('Draw something today to make it {days} days.', { days: days + 1 }),
});

/** Someone asks a player to be friends, or has said yes to them. */
export const friendAskText = (username: string, t: Translate<SharedKey>) => ({
  title: t('{name} wants to be your friend', { name: username }),
  body: t('Tap to answer.'),
});
export const friendYesText = (username: string, t: Translate<SharedKey>) => ({
  title: t('{name} accepted your friend request', { name: username }),
  body: t('See who’s ahead on your friends leaderboard.'),
});

/** This many new players are named in one alert: with more, the rest are only counted. */
const NAMED = 5;
/** (In English only.) To whoever looks after the game: who has made an account since the last alert, `all` players there are now. */
export function joinedText(joined: { username: string; team: Team }[], all: number) {
  const total = `That makes ${all.toLocaleString('en-US')} ${all === 1 ? 'player' : 'players'}.`;
  if (joined.length === 1) {
    return { title: `New player: ${joined[0].username}`, body: `On Team ${TEAM_NAMES[joined[0].team]}. ${total}` };
  }
  const names = joined.map((p) => p.username);
  const more = names.length - NAMED;
  const last = more > 0 ? `${more.toLocaleString('en-US')} more` : names.at(-1);
  return {
    title: `${joined.length.toLocaleString('en-US')} new players`,
    body: `${names.slice(0, more > 0 ? NAMED : -1).join(', ')} and ${last}. ${total}`,
  };
}
