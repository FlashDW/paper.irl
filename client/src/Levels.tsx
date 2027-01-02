import { ACHIEVEMENTS, FRIEND_XP, GOAL_KEYS, STATS, goalText, hasEarned, levelInfo, statText, type Achievement, type Counts } from '../../shared/levels';
import { streakOn, type Streak } from '../../shared/streak';
import { Flame } from './icons';
import { locale, t } from './lang';
import { rich } from './rich';
import { num } from './text';

/** "Level 3", for anyone's profile. */
export const levelLine = (level: number) => t('Level {n}', { n: level });

/** A player's level next to their name on a leaderboard (nothing, from a server that doesn't say). */
export function LevelTag({ level }: { level: number | undefined }) {
  if (!level) return null;
  return (
    <span className="level-tag" role="img" aria-label={levelLine(level)}>
      {t('Lvl {n}', { n: level })}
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
          <b>{levelLine(info.level)}</b>
          <span className="small muted">{t('Earn XP with achievements, and by inviting friends')}</span>
        </span>
        <span className="level-xp">{num(info.xp)} XP</span>
      </div>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={span} aria-valuenow={done} aria-label={t('XP toward the next level')}>
        <span style={{ width: `${Math.min(100, (done / span) * 100)}%` }} />
      </div>
      <p className="small muted level-next">
        {info.next
          ? t('{xp} XP to level {n}.', { xp: info.next.xp - info.xp, n: info.next.level })
          : t('Top level. Well done!')}
      </p>
    </div>
  );
}

/** Your streak as it stands today (a day number), what keeps it going, and the longest you've had. */
export function StreakCard({ streak, best, today }: { streak: Streak | null; best: number; today: number }) {
  const { days, done } = streakOn(streak, today);
  return (
    <div className={`streak-card${done ? ' on' : ''}`}>
      <span className="row-icon streak-icon">
        <Flame lit={done} size={22} />
      </span>
      <span className="level-title">
        <b>{days ? t('{n}-day streak', { n: days }) : t('No streak right now')}</b>
        <span className="small muted">
          {done
            ? t('Done for today. Draw tomorrow to make it {n}.', { n: days + 1 })
            : days
              ? t('Draw today to make it {n}. It ends at midnight.', { n: days + 1 })
              : t('Draw something every day to build one.')}
        </span>
      </span>
      {best > 1 && (
        <span className="streak-best">
          <b>{num(best)}</b>
          <span className="small muted">{t('longest')}</span>
        </span>
      )}
    </div>
  );
}

/** Another player's streak, next to the pixels they hold: how many days (0: none right now). */
export function StreakStat({ days }: { days: number }) {
  return (
    <div className="stat">
      <span className="stat-value streak-days">
        <Flame lit={days > 0} size={24} />
        <span>{rich('<b>{n}</b> {n|day|days}', { n: days })}</span>
      </span>
      <span className="stat-label">{t('Streak')}</span>
    </div>
  );
}

/** Every achievement, one row per count: the next goal, how close you are, and what you have earned. */
export function AchievementList({ counts }: { counts: Counts }) {
  const total = ACHIEVEMENTS.length;
  const got = ACHIEVEMENTS.filter((a) => hasEarned(a, counts)).length;
  return (
    <div className="section achievements">
      <h4>
        {t('Achievements')} <span className="muted">{t('{got} of {total}', { got, total })}</span>
      </h4>
      <ul className="group">
        {GOAL_KEYS.map((stat) => {
          const tiers = ACHIEVEMENTS.filter((a) => a.stat === stat);
          const won = tiers.filter((a) => hasEarned(a, counts));
          const next = tiers.find((a) => !hasEarned(a, counts));
          const value = counts[stat];
          const { hint } = STATS[stat];
          const from = won.at(-1)?.goal ?? 0;
          const pct = next ? Math.min(100, ((value - from) / (next.goal - from)) * 100) : 100;
          return (
            <li key={stat} className={next ? '' : 'done'}>
              <div className="ach-head">
                <b>{t(STATS[stat].title)}</b>
                <span className="pips" aria-label={t('{got} of {total} earned', { got: won.length, total: tiers.length })}>
                  {tiers.map((a) => (
                    <span key={a.id} className={hasEarned(a, counts) ? 'on' : ''} title={t(a.name)} />
                  ))}
                </span>
                <span className="ach-count">
                  {next ? `${statText(stat, value, locale())} / ${statText(stat, next.goal, locale())}` : `${statText(stat, value, locale())} ✓`}
                </span>
              </div>
              {next ? (
                <p className="small ach-next">
                  <span>
                    <b>{t(next.name)}</b>: {goalText(next, t, locale())}
                  </span>
                  <span className="ach-xp">+{next.xp} XP</span>
                </p>
              ) : (
                <p className="small ach-next muted">{t('All {n} earned.', { n: tiers.length })}</p>
              )}
              <div className="bar thin">
                <span style={{ width: `${pct}%` }} />
              </div>
              {won.length > 0 && <p className="small muted ach-won">{t('Earned: {names}', { names: won.map((a) => t(a.name)).join(', ') })}</p>}
              {hint && <p className="small muted ach-hint">{t(hint)}</p>}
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
  const names = fresh.map((a) => t(a.name)).join(', ');
  const earnedText = fresh.length ? `${names}: +${num(xp)} XP.` : '';
  const inARow = streak ? t('{n} days in a row!', { n: streak }) : '';
  if (newLevel) {
    const friendText =
      friend === null
        ? ''
        : friend
          ? t('You and {friend} each get {xp} XP for playing together.', { friend, xp: FRIEND_XP })
          : t('You get {xp} XP for playing together.', { xp: FRIEND_XP });
    return {
      title: t('Level {n}!', { n: newLevel }),
      text: [inARow, earnedText, friendText].filter(Boolean).join(' ') || t('Keep drawing to reach the next one.'),
    };
  }
  if (friend !== null) {
    return {
      title: friend ? t('You and {friend} each get {xp} XP!', { friend, xp: FRIEND_XP }) : t('You get {xp} XP!', { xp: FRIEND_XP }),
      text: [inARow, earnedText].filter(Boolean).join(' ') || t('For playing together.'),
    };
  }
  if (streak) return { title: inARow, text: earnedText || t('Draw tomorrow to make it {n}.', { n: streak + 1 }) };
  if (fresh.length === 1) {
    const a = fresh[0];
    return { title: t('Achievement: {name}', { name: t(a.name) }), text: `${goalText(a, t, locale())}. +${num(a.xp)} XP` };
  }
  return { title: t('{n} achievements', { n: fresh.length }), text: `${names}. +${num(xp)} XP` };
}
