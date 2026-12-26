/**
 * Levels and achievements. Each achievement is a goal for one of a player's counts (pixels drawn,
 * distance travelled while drawing, loops closed, …). Reaching it gives XP, and so does each friend
 * who joins by the player's invitation. XP sets the player's level, a badge that shows how much they
 * have done. Everyone draws the same 1-pixel trail.
 * Shared by the server (which counts) and the game (which shows the progress).
 */

/** What a player has done, as counted by the server (see Store.recordProgress). */
export type StatKey = 'painted' | 'distance' | 'loops' | 'days' | 'streak' | 'captured' | 'owned' | 'friends';
export const STAT_KEYS: StatKey[] = ['painted', 'distance', 'loops', 'days', 'streak', 'captured', 'owned', 'friends'];
export type Counts = Record<StatKey, number>;
/** The counts with achievements to reach. (Friends give XP themselves, each of them: FRIEND_XP.) */
export type GoalKey = Exclude<StatKey, 'friends'>;

const plain = (n: number) => n.toLocaleString('en');
/** Metres as the game shows them: "800 m", "1 km", "12.5 km". */
export const formatDistance = (m: number) =>
  m < 1000 ? `${Math.floor(m)} m` : `${(Math.floor(m / 100) / 10).toLocaleString('en')} km`;

/** Each count, as the achievement list describes it. `show` writes a value of it. */
export const STATS: Record<GoalKey, { title: string; goal: (n: string) => string; show: (n: number) => string; hint?: string }> = {
  painted: { title: 'Drawing', goal: (n) => `Draw ${n} pixels`, show: plain },
  distance: { title: 'Distance', goal: (n) => `Travel ${n} while drawing`, show: formatDistance },
  loops: {
    title: 'Loops',
    goal: (n) => (n === '1' ? 'Close a loop' : `Close ${n} loops`),
    show: plain,
    hint: 'Close a ring of your team\'s color (your trail, an earlier one or a teammate\'s) and everything inside turns your color.',
  },
  days: { title: 'Days', goal: (n) => `Draw on ${n} different days`, show: plain },
  streak: { title: 'Longest streak', goal: (n) => `Draw ${n} days in a row`, show: plain },
  captured: { title: 'Takeovers', goal: (n) => `Take ${n} pixels from other teams`, show: plain },
  owned: { title: 'Land', goal: (n) => `Hold ${n} pixels at once`, show: plain },
};
export const GOAL_KEYS = Object.keys(STATS) as GoalKey[];

export interface Achievement {
  id: string;
  stat: GoalKey;
  goal: number;
  xp: number;
  name: string;
}

const tiers = (stat: GoalKey, list: [goal: number, name: string, xp: number][]): Achievement[] =>
  list.map(([goal, name, xp]) => ({ id: `${stat}-${goal}`, stat, goal, xp, name }));

/** Every achievement, each count's goals from easiest to hardest. */
export const ACHIEVEMENTS: Achievement[] = [
  ...tiers('painted', [[10, 'First strokes', 25], [100, 'Painter', 50], [500, 'Artist', 100], [2_000, 'Muralist', 200], [10_000, 'Master painter', 400], [50_000, 'Legend', 600]]),
  ...tiers('distance', [[1_000, 'Stroller', 25], [10_000, 'Rover', 100], [100_000, 'Voyager', 250], [1_000_000, 'Odyssey', 500]]),
  ...tiers('loops', [[1, 'Lasso', 25], [10, 'Fencer', 100], [50, 'Enclosure master', 250]]),
  ...tiers('days', [[2, 'Back again', 25], [7, 'Regular', 100], [30, 'Devoted', 250], [100, 'Fixture', 500]]),
  ...tiers('streak', [[3, 'On a roll', 50], [7, 'Full week', 150], [30, 'Unstoppable', 400], [100, 'Eternal flame', 800]]),
  ...tiers('captured', [[25, 'Raider', 50], [250, 'Conqueror', 150], [2_500, 'Warlord', 300]]),
  ...tiers('owned', [[100, 'Landowner', 50], [1_000, 'Landlord', 150], [5_000, 'Tycoon', 300]]),
];

/** XP needed for each level (level 1 is the first entry). */
export const LEVELS: { xp: number }[] = [{ xp: 0 }, { xp: 100 }, { xp: 300 }, { xp: 700 }, { xp: 1_400 }, { xp: 2_400 }];
export const MAX_LEVEL = LEVELS.length;

export const hasEarned = (a: Achievement, counts: Partial<Counts>) => (counts[a.stat] ?? 0) >= a.goal;

/** The achievements these counts have reached. */
export const earned = (counts: Partial<Counts>) => ACHIEVEMENTS.filter((a) => hasEarned(a, counts));

/**
 * A friend who joined by an invitation counts once they have drawn this many pixels (about a loop
 * around a city block): then they and the friend who invited them both get FRIEND_XP.
 */
export const INVITE_PIXELS = 100;
export const FRIEND_XP = 100;

export const xpOf = (counts: Partial<Counts>) => earned(counts).reduce((sum, a) => sum + a.xp, 0) + FRIEND_XP * (counts.friends ?? 0);

/** The level (1 to MAX_LEVEL) this much XP reaches. */
export function levelOf(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= LEVELS[level].xp) level++;
  return level;
}

/** Everything the game shows about a player's level. */
export function levelInfo(counts: Partial<Counts>) {
  const xp = xpOf(counts);
  const level = levelOf(xp);
  const next = level < MAX_LEVEL ? { level: level + 1, ...LEVELS[level] } : null;
  return { xp, level, levelXp: LEVELS[level - 1].xp, next };
}
