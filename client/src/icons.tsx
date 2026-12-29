import { TEAM_NAMES, type Team } from '../../shared/protocol';
import { t } from './lang';
import { useColorBlind } from './teamColors';

const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const IconLocate = () => (
  <svg {...base}><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
);
export const IconBoard = () => (
  <svg {...base}><path d="M6 20V11M12 20V4M18 20v-6" /></svg>
);
export const IconHelp = () => (
  <svg {...base}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.85.8c0 1.7-2.45 2.2-2.45 3.9" /><circle cx="12" cy="17.1" r="0.6" fill="currentColor" /></svg>
);
export const IconClose = () => (
  <svg {...base}><path d="M6 6l12 12M18 6L6 18" /></svg>
);
/** Each team's shape in color-blind mode, the same as inside its pixels on the map (teamMarks.ts). */
const SHAPES: Record<Team, React.ReactElement> = {
  red: <path d="M6 1.2 11 10.4H1z" />,
  blue: <rect x="1.7" y="1.7" width="8.6" height="8.6" />,
  green: <circle cx="6" cy="6" r="4.8" />,
  yellow: <path d="M6 .4 11.6 6 6 11.6 .4 6z" />,
};
const TeamShape = ({ team, big, label }: { team: Team; big?: boolean; label?: string }) => (
  <svg className={`team-shape${big ? ' big' : ''}`} viewBox="0 0 12 12" style={{ fill: `var(--${team})` }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
    {SHAPES[team]}
  </svg>
);
/** A team in a list: a dot in its color (in color-blind mode, its shape). */
export const TeamDot = ({ team }: { team: Team }) => {
  const label = t('Team {team}', { team: t(TEAM_NAMES[team]) });
  return useColorBlind() ? <TeamShape team={team} label={label} /> : <span className={`team-dot ${team}`} aria-label={label} />;
};
/** The same in the drawing bar, beside the team's name. */
export const TeamChip = ({ team }: { team: Team }) =>
  useColorBlind() ? <TeamShape team={team} big /> : <span className={`team-chip ${team}`} aria-hidden />;
export const Logo = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 3 3" shapeRendering="crispEdges" aria-hidden>
    <rect width="3" height="3" fill="#fff" />
    <rect width="1" height="1" fill="#e53935" />
    <rect x="2" width="1" height="1" fill="#f2c200" />
    <rect x="1" y="1" width="1" height="1" fill="#1a1a1a" />
    <rect y="2" width="1" height="1" fill="#2e9d48" />
    <rect x="2" y="2" width="1" height="1" fill="#1e6fe5" />
  </svg>
);
export const IconReplay = () => (
  <svg {...base}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></svg>
);
export const IconPlay = () => (
  <svg {...base}><path d="M7 4.5v15l12-7.5z" fill="currentColor" /></svg>
);
export const IconPause = () => (
  <svg {...base}><path d="M8 5v14M16 5v14" strokeWidth={3} /></svg>
);
export const IconRefresh = () => (
  <svg {...base}><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 21v-5h-5" /></svg>
);
export const IconFriends = () => (
  <svg {...base}><circle cx="9.5" cy="8" r="3.5" /><path d="M3 20v-1.5A3.5 3.5 0 0 1 6.5 15h6a3.5 3.5 0 0 1 3.5 3.5V20" /><path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6" /><path d="M21 20v-1.5a3.5 3.5 0 0 0-2.6-3.4" /></svg>
);
export const IconShare = () => (
  <svg {...base}><path d="M12 15V3" /><path d="M8 6.8 12 3l4 3.8" /><path d="M7.5 10H5v11h14V10h-2.5" /></svg>
);
export const IconWalk = () => (
  <svg {...base}><circle cx="13" cy="4.5" r="1.8" fill="currentColor" /><path d="M9 21l2.5-6.5L14 17v4M10.5 9.5l2.5-2 2.5 3 3 1M11.5 14.5l1-5M9.5 12.5l1-3" /></svg>
);
export const IconStop = () => (
  <svg {...base}><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
);
export const IconBell = () => (
  <svg {...base} aria-hidden><path d="M6 16v-5.5a6 6 0 0 1 12 0V16l1.8 2.2H4.2z" /><path d="M10 21h4" /></svg>
);
/** A streak's flame, drawn in pixels like the logo: lit once you've drawn that day. */
export const Flame = ({ lit, size = 16 }: { lit: boolean; size?: number }) => (
  <svg className={`flame${lit ? ' lit' : ''}`} width={size * 0.8} height={size} viewBox="0 0 8 10" shapeRendering="crispEdges" aria-hidden>
    <path className="out" d="M4 0h1v1h1v2h1v2h1v3h-1v1h-1v1h-4v-1h-1v-1h-1v-2h1v-2h1v-2h1v1h1z" />
    <path className="in" d="M4 5h1v2h1v2h-1v1h-2v-1h-1v-2h1v-1h1z" />
  </svg>
);
export const IconAlert = () => (
  <svg {...base} aria-hidden><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4" /><circle cx="12" cy="17.2" r="0.6" fill="currentColor" /></svg>
);
