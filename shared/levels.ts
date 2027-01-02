/**
 * Levels and achievements. Each achievement is a goal for one of a player's counts (pixels drawn,
 * distance travelled while drawing, loops closed, …). Reaching it gives XP, and so does each friend
 * who joins by the player's invitation. XP sets the player's level, a badge that shows how much they
 * have done. Everyone draws the same 1-pixel trail. Neither ends: there is always a next goal for each
 * count, and a next level.
 * Shared by the server (which counts) and the game (which shows the progress).
 */

import type { PlainShared, SharedKey } from './es.js';
import type { Translate } from './i18n.js';

/** What a player has done, as counted by the server (see Store.recordProgress). */
export type StatKey = 'painted' | 'distance' | 'loops' | 'days' | 'streak' | 'captured' | 'owned' | 'friends';
export const STAT_KEYS: StatKey[] = ['painted', 'distance', 'loops', 'days', 'streak', 'captured', 'owned', 'friends'];
export type Counts = Record<StatKey, number>;
/** The counts with achievements to reach. (Friends give XP themselves, each of them: FRIEND_XP.) */
export type GoalKey = Exclude<StatKey, 'friends'>;

/** Metres as the game shows them: "800 m", "1 km", "12.5 km". */
export const formatDistance = (m: number, locale = 'en-US') =>
  m < 1000 ? `${Math.floor(m)} m` : `${(Math.floor(m / 100) / 10).toLocaleString(locale)} km`;

/** Each count, as the achievement list describes it. */
export const STATS: Record<GoalKey, { title: PlainShared; hint?: PlainShared }> = {
  painted: { title: 'Drawing' },
  distance: { title: 'Distance' },
  loops: {
    title: 'Loops',
    hint: "Close a ring of your team's color (your trail, an earlier one or a teammate's) and everything inside turns your color.",
  },
  days: { title: 'Days' },
  streak: { title: 'Longest streak' },
  captured: { title: 'Takeovers' },
  owned: { title: 'Land' },
};
export const GOAL_KEYS = Object.keys(STATS) as GoalKey[];
/** A value of a count, as shown: "1.26M" from a million on (never rounded up to a goal that isn't reached). */
export function statText(stat: GoalKey, n: number, locale?: string): string {
  if (stat === 'distance') return formatDistance(n, locale);
  if (n < 1_000_000) return n.toLocaleString(locale);
  const step = 10 ** (Math.floor(Math.log10(n)) - 2);
  return (Math.floor(n / step) * step).toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 2 });
}

/** What to do for an achievement: "Draw 500 pixels". */
export function goalText({ stat, goal: n }: Pick<Achievement, 'stat' | 'goal'>, t: Translate<SharedKey>, locale?: string): string {
  switch (stat) {
    case 'painted':
      return t('Draw {n} pixels', { n });
    case 'distance':
      return t('Travel {distance} while drawing', { distance: formatDistance(n, locale) });
    case 'loops':
      return n === 1 ? t('Close a loop') : t('Close {n} loops', { n });
    case 'days':
      return t('Draw on {n} different days', { n });
    case 'streak':
      return t('Draw {n} days in a row', { n });
    case 'captured':
      return t('Take {n} pixels from other teams', { n });
    case 'owned':
      return t('Hold {n} pixels at once', { n });
  }
}

export interface Achievement {
  id: string;
  stat: GoalKey;
  goal: number;
  xp: number;
  name: PlainShared;
  /** 1, or the number that goes with the name: "Legend 2" (see BEYOND). */
  nth: number;
}
/** An achievement's name, as shown. */
export const nameOf = ({ name, nth }: Achievement, t: Translate<SharedKey>) => (nth > 1 ? `${t(name)} ${nth}` : t(name));

const tier = (stat: GoalKey, goal: number, name: PlainShared, xp: number, nth = 1): Achievement => ({ id: `${stat}-${goal}`, stat, goal, xp, name, nth });
const tiers = (stat: GoalKey, list: [goal: number, name: PlainShared, xp: number][]): Achievement[] =>
  list.map(([goal, name, xp]) => tier(stat, goal, name, xp));

/** The achievements with a name of their own, each count's goals from easiest to hardest. */
export const ACHIEVEMENTS: Achievement[] = [
  ...tiers('painted', [[10, 'First strokes', 25], [100, 'Painter', 50], [500, 'Artist', 100], [2_000, 'Muralist', 200], [10_000, 'Master painter', 400], [50_000, 'Legend', 600]]),
  ...tiers('distance', [[1_000, 'Stroller', 25], [10_000, 'Rover', 100], [100_000, 'Voyager', 250], [1_000_000, 'Odyssey', 500]]),
  ...tiers('loops', [[1, 'Lasso', 25], [10, 'Fencer', 100], [50, 'Enclosure master', 250]]),
  ...tiers('days', [[2, 'Back again', 25], [7, 'Regular', 100], [30, 'Devoted', 250], [100, 'Fixture', 500]]),
  ...tiers('streak', [[3, 'On a roll', 50], [7, 'Full week', 150], [30, 'Unstoppable', 400], [100, 'Eternal flame', 800]]),
  ...tiers('captured', [[25, 'Raider', 50], [250, 'Conqueror', 150], [2_500, 'Warlord', 300]]),
  ...tiers('owned', [[100, 'Landowner', 50], [1_000, 'Landlord', 150], [5_000, 'Tycoon', 300]]),
];

/**
 * After a count's last name its goals go on, for this much XP each: Legend, Legend 2, Legend 3, … They
 * are 1, 2, 5, 10, 20, 50 and so on, as some players draw a hundred times what others do. But days only
 * pass one by one, so those are `every` so many.
 */
const BEYOND: Record<GoalKey, { xp: number; every?: number }> = {
  painted: { xp: 600 },
  distance: { xp: 500 },
  loops: { xp: 250 },
  days: { xp: 250, every: 50 },
  streak: { xp: 400, every: 50 },
  captured: { xp: 300 },
  owned: { xp: 300 },
};

/** A count's goals from easiest to hardest. They never end. */
function* goalsOf(stat: GoalKey): Generator<Achievement, never> {
  const named = ACHIEVEMENTS.filter((a) => a.stat === stat);
  yield* named;
  const last = named[named.length - 1];
  const { xp, every } = BEYOND[stat];
  let nth = 1;
  if (every) for (let goal = last.goal + every; ; goal += every) yield tier(stat, goal, last.name, xp, ++nth);
  for (let ten = 1; ; ten *= 10) for (const n of [1, 2, 5]) if (n * ten > last.goal) yield tier(stat, n * ten, last.name, xp, ++nth);
}

/** What a count has reached, and the goal after that. */
export function goalsFor(stat: GoalKey, value = 0): { won: Achievement[]; next: Achievement } {
  const won: Achievement[] = [];
  const goals = goalsOf(stat);
  let next = goals.next().value;
  while (value >= next.goal) {
    won.push(next);
    next = goals.next().value;
  }
  return { won, next };
}

/** The achievements these counts have reached. */
export const earned = (counts: Partial<Counts>) => GOAL_KEYS.flatMap((stat) => goalsFor(stat, counts[stat]).won);

/**
 * A friend who joined by an invitation counts once they have drawn this many pixels (about a loop
 * around a city block): then they and the friend who invited them both get FRIEND_XP.
 */
export const INVITE_PIXELS = 100;
export const FRIEND_XP = 100;

export const xpOf = (counts: Partial<Counts>) => earned(counts).reduce((sum, a) => sum + a.xp, 0) + FRIEND_XP * (counts.friends ?? 0);

/** XP at which each of the first levels begins (level 1 is the first entry). */
const LEVELS = [0, 100, 300, 700, 1_400, 2_400];
/** XP at which a level begins. Past LEVELS, each one takes 100 XP more than the one before: 1,100, 1,200, … */
export function xpFor(level: number): number {
  const past = level - LEVELS.length;
  return past <= 0 ? LEVELS[level - 1] : LEVELS[LEVELS.length - 1] + 1_000 * past + 50 * past * (past + 1);
}

/** The level (1 and up) this much XP reaches. */
export function levelOf(xp: number): number {
  let level = 1;
  while (xp >= xpFor(level + 1)) level++;
  return level;
}

/** Everything the game shows about a player's level. */
export function levelInfo(counts: Partial<Counts>) {
  const xp = xpOf(counts);
  const level = levelOf(xp);
  return { xp, level, levelXp: xpFor(level), next: { level: level + 1, xp: xpFor(level + 1) } };
}
