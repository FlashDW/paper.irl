import { ACHIEVEMENTS, FRIEND_XP, GOAL_KEYS, STATS, hasEarned, levelInfo, type Achievement, type Counts } from '../../shared/levels';
import { streakOn, type Streak } from '../../shared/streak';
import { Flame } from './icons';

const fmt = (n: number) => n.toLocaleString();

/** "Level 3", for anyone's profile. */
export const levelLine = (level: number) => `Level ${level}`;

/** A player's level next to their name on a leaderboard (nothing, from a server that doesn't say). */
export function LevelTag({ level }: { level: number | undefined }) {
  if (!level) return null;
  return (
    <span className="level-tag" role="img" aria-label={levelLine(level)}>
      Lvl {level}
    </span>
  );
}

/** Your level, XP, and how far it is to the next level. */
export function LevelCard({ counts }: { counts: Counts }) {
  const info = levelInfo(counts);
  const span = info.next ? info.next.xp - info.levelXp : 1;
  const done = info.next ? info.xp - info.levelXp : 1;
  return (
    <div className="level-card">
      <div className="level-head">
        <span className="level-badge" aria-hidden>{info.level}</span>
        <span className="level-title">
          <b>Level {info.level}</b>
          <span className="small muted">Earn XP with achievements, and by inviting friends</span>
        </span>
        <span className="level-xp">{fmt(info.xp)} XP</span>
      </div>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={span} aria-valuenow={done} aria-label="XP toward the next level">
        <span style={{ width: `${Math.min(100, (done / span) * 100)}%` }} />
      </div>
      <p className="small muted level-next">
        {info.next
          ? `${fmt(info.next.xp - info.xp)} XP to level ${info.next.level}.`
          : 'Top level. Well done!'}
      </p>
    </div>
  );
}

/** Your streak as it stands today (a day number), what keeps it going, and the longest you've had. */
export function StreakCard({ streak, best, today }: { streak: Streak | null; best: number; today: number }) {
  const { days, done } = streakOn(streak, today);
  return (
    <div className={`streak-card${done ? ' on' : ''}`}>
      <Flame lit={done} size={40} />
      <span className="level-title">
        <b>{days ? `${days}-day streak` : 'No streak right now'}</b>
        <span className="small muted">
          {done
            ? `Done for today. Draw tomorrow to make it ${days + 1}.`
            : days
              ? `Draw today to make it ${days + 1}. It ends at midnight.`
              : 'Draw something every day to build one.'}
        </span>
      </span>
      {best > 1 && (
        <span className="streak-best">
          <b>{fmt(best)}</b>
          <span className="small muted">longest</span>
        </span>
      )}
    </div>
  );
}

/** Every achievement, one row per count: the next goal, how close you are, and what you have earned. */
export function AchievementList({ counts }: { counts: Counts }) {
  const total = ACHIEVEMENTS.length;
  const got = ACHIEVEMENTS.filter((a) => hasEarned(a, counts)).length;
  return (
    <div className="achievements">
      <h4>
        Achievements <span className="muted">{got} of {total}</span>
      </h4>
      <ul>
        {GOAL_KEYS.map((stat) => {
          const tiers = ACHIEVEMENTS.filter((a) => a.stat === stat);
          const won = tiers.filter((a) => hasEarned(a, counts));
          const next = tiers.find((a) => !hasEarned(a, counts));
          const value = counts[stat];
          const from = won.at(-1)?.goal ?? 0;
          const pct = next ? Math.min(100, ((value - from) / (next.goal - from)) * 100) : 100;
          return (
            <li key={stat} className={next ? '' : 'done'}>
              <div className="ach-head">
                <b>{STATS[stat].title}</b>
                <span className="pips" aria-label={`${won.length} of ${tiers.length} earned`}>
                  {tiers.map((a) => (
                    <span key={a.id} className={hasEarned(a, counts) ? 'on' : ''} title={a.name} />
                  ))}
                </span>
                <span className="ach-count">
                  {next ? `${STATS[stat].show(value)} / ${STATS[stat].show(next.goal)}` : `${STATS[stat].show(value)} ✓`}
                </span>
              </div>
              {next ? (
                <p className="small ach-next">
                  <span>
                    <b>{next.name}</b>: {STATS[stat].goal(STATS[stat].show(next.goal))}
                  </span>
                  <span className="ach-xp">+{next.xp} XP</span>
                </p>
              ) : (
                <p className="small ach-next muted">All {tiers.length} earned.</p>
              )}
              <div className="bar thin">
                <span style={{ width: `${pct}%` }} />
              </div>
              {won.length > 0 && <p className="small muted ach-won">Earned: {won.map((a) => a.name).join(', ')}</p>}
              {STATS[stat].hint && <p className="small muted ach-hint">{STATS[stat].hint}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * What to say about achievements just earned, a level just reached, a streak that just grew to this
 * many days, and the XP for playing with a friend (their name, '' if it isn't known), if any.
 */
export function celebrationText(
  fresh: Achievement[],
  newLevel: number | null,
  streak: number | null,
  friend: string | null,
): { title: string; text: string } {
  const xp = fresh.reduce((n, a) => n + a.xp, 0);
  const names = fresh.map((a) => a.name).join(', ');
  const earnedText = fresh.length ? `${names}: +${fmt(xp)} XP.` : '';
  const inARow = streak ? `${streak} days in a row` : '';
  const both = friend ? `You and ${friend} each get ${FRIEND_XP} XP` : `You get ${FRIEND_XP} XP`;
  const friendText = friend !== null ? `${both} for playing together.` : '';
  if (newLevel) {
    return {
      title: `Level ${newLevel}!`,
      text: [inARow && `${inARow}!`, earnedText, friendText].filter(Boolean).join(' ') || 'Keep drawing to reach the next one.',
    };
  }
  if (friend !== null) {
    return { title: `${both}!`, text: [inARow && `${inARow}!`, earnedText].filter(Boolean).join(' ') || 'For playing together.' };
  }
  if (streak) return { title: `${inARow}!`, text: earnedText || `Draw tomorrow to make it ${streak + 1}.` };
  if (fresh.length === 1) {
    const a = fresh[0];
    return { title: `Achievement: ${a.name}`, text: `${STATS[a.stat].goal(STATS[a.stat].show(a.goal))}. +${fmt(a.xp)} XP` };
  }
  return { title: `${fresh.length} achievements`, text: `${names}. +${fmt(xp)} XP` };
}
