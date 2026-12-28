import { TEAMS, TEAM_NAMES, type Team } from './protocol.js';

/**
 * What a player can get alerts about, each turned on by itself: another team taking their land, and
 * their streak about to end. And for whoever looks after the game: someone making an account.
 */
export type AlertKind = 'land' | 'streak' | 'joined';
export const ALERT_KINDS: AlertKind[] = ['land', 'streak', 'joined'];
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
export function takenText(taken: LandAlert['taken']): string {
  const teams = TEAMS.filter((t) => taken[t]).sort((a, b) => taken[b]! - taken[a]!);
  const names = teams.map((t) => TEAM_NAMES[t]);
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? 'Another team');
  const n = teams.reduce((sum, t) => sum + taken[t]!, 0);
  return `${who} took ${n.toLocaleString('en-US')} of your pixels`;
}

/** The reminder on the evening of a day without drawing, `days` being the streak it would end. */
export const streakEndText = (days: number) => ({
  title: `Your ${days}-day streak ends at midnight`,
  body: `Draw something today to make it ${days + 1} days.`,
});

/** This many new players are named in one alert: with more, the rest are only counted. */
const NAMED = 5;
/** To whoever looks after the game: who has made an account since the last alert, `all` players there are now. */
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
