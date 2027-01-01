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

/** Land another team took from a player since their last alert about that team (GET /api/alerts/last). */
export interface LandAlert {
  /** When the player was told. */
  at: number;
  /** How many pixels it took. (More than one team: in alerts from before each was about one.) */
  taken: Partial<Record<Team, number>>;
  /** The player's friends who took some of those, each with the team it was for. */
  friends: { username: string; team: Team; n: number }[];
  /** A cell in the middle of the biggest piece taken at once: where the map goes to show it. */
  x: number;
  y: number;
  /** The pixels themselves, in the order they were taken, for the app to play it (none: from before there was that). */
  replay: LostPiece[];
}

/** Pixels taken in one go, on the way past or by closing a loop round them. In what order is told, and never when. */
export interface LostPiece {
  team: Team;
  /** What a loop filled in, all at once. */
  loop: boolean;
  /** Rows of them, flat [y, x0, x1, …] (x1 included). */
  runs: number[];
}

/** This many friends are named in one alert: with more, the rest count for their team. */
const FRIENDS_NAMED = 3;
/**
 * "Red took 312 of your pixels", or "Red and Blue took…": the team that took most first. Friends go by
 * their username, before the teams of whoever else took some: "maple_fox and Red took…".
 */
export function takenText(taken: LandAlert['taken'], t: Translate<SharedKey>, friends: LandAlert['friends'] = []): string {
  const others = { ...taken };
  const names = new Set<string>(); // (someone who changed teams in between is there twice)
  for (const f of [...friends].sort((a, b) => b.n - a.n)) {
    if (names.size === FRIENDS_NAMED && !names.has(f.username)) continue;
    names.add(f.username);
    others[f.team] = (others[f.team] ?? 0) - f.n;
  }
  const teams = TEAMS.filter((team) => others[team]! > 0).sort((a, b) => others[b]! - others[a]!);
  const who = [...names, ...teams.map((team) => t(TEAM_NAMES[team]))];
  const n = Object.values(taken).reduce((sum, some) => sum + some, 0);
  return t('{teams} {k|took|took} {n} of your pixels', { teams: listText(who, t) || t('Another team'), k: who.length || 1, n });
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
