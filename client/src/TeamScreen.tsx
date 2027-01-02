import type { CSSProperties, ReactNode } from 'react';
import { TEAM_NAMES, type Team } from '../../shared/protocol';
import { TeamShape } from './icons';
import { t } from './lang';
import { useStatusBar } from './statusBar';
import { useColorBlind } from './teamColors';

/** A team's colors, for what is styled with `--team` (its text on top of it: `--team-ink`; on white: `--team-text`). */
export const teamStyle = (team: Team) =>
  ({
    '--team': `var(--${team})`,
    '--team-ink': `var(--on-${team})`,
    '--team-text': `var(--${team}-text)`,
    '--team-shade': `var(--shade-${team})`,
  }) as CSSProperties;

/** Welcome: the screen fills with your team's color. Someone new meets their team on it, and the tour opens with it. */
export function TeamScreen({ team, children }: { team: Team; children: ReactNode }) {
  const colorBlind = useColorBlind();
  // (What is written on yellow, and on color-blind mode's light green, is dark.)
  useStatusBar(team === 'yellow' || (team === 'green' && colorBlind) ? 'light' : 'dark');
  return (
    <div className="tour tour-welcome" style={teamStyle(team)} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="tour-mosaic" aria-hidden>
        {MOSAIC.map((m, i) => (
          <span key={i} style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.size, height: m.size, opacity: m.alpha, animationDelay: `${m.delay}ms, ${m.delay + 600}ms` }} />
        ))}
      </div>
      <div className="tour-welcome-body">
        <div className="tour-badge" aria-hidden>
          {colorBlind ? <TeamShape team={team} big /> : <span />}
        </div>
        <p className="tour-kicker">{t('Welcome to Paper.irl')}</p>
        <h1 id="tour-title">{t('You’re on Team {team}', { team: t(TEAM_NAMES[team]) })}</h1>
        {children}
      </div>
    </div>
  );
}

/** The squares drifting behind it: the same every time (a fixed pseudo-random sequence). */
const MOSAIC = mosaicSquares();
function mosaicSquares() {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: 34 }, () => ({
    x: rand() * 100,
    y: rand() * 100,
    size: Math.round(10 + rand() ** 2 * 54),
    alpha: 0.1 + rand() * 0.28,
    delay: Math.round(rand() * 1100),
  }));
}
