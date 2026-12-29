import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { listText } from '../../shared/alerts';
import { lngLatToCell, type Cell } from '../../shared/grid';
import { FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { TEAMS, TEAM_NAMES, type Team } from '../../shared/protocol';
import type { CanvasMap, Pad } from './canvasMap';
import { ColorHelp } from './Display';
import { IconAlert, IconReplay, IconWalk } from './icons';
import { t } from './lang';
import { rich } from './rich';
import { pixelsText } from './text';
import { demoScene, type DemoScene } from './tutorialDemo';
import { buzz } from './native';
import { canDrawInBackground } from './backgroundTrip';

/**
 * How to play, shown right after making an account (and again from your profile). The game's own
 * map is the stage: it dives down to where you are, a demo walk draws a trail, cuts through another
 * team's pixels and closes a loop that floods in; then the game's buttons are pointed out. Nothing
 * in the demo is real: it is never sent to the server, and it is gone when the tutorial ends.
 */

type StepId = 'welcome' | 'you' | 'move' | 'take' | 'loop' | 'board' | 'safety' | 'go';
const STEPS: StepId[] = ['welcome', 'you', 'move', 'take', 'loop', 'board', 'safety', 'go'];
/** Steps played on the map. */
const MAP_STEPS = new Set<StepId>(['you', 'move', 'take', 'loop']);
/** Steps that point at one of the game's buttons (which show again for them). */
const SPOTS: Partial<Record<StepId, string>> = {
  board: '.top-actions .board-btn',
  go: '.draw-btn.start',
};
/** Where the demo plays when your location is not known and the map shows no place in particular: a block in Barcelona. */
const EXAMPLE_SPOT: [number, number] = [2.1649, 41.3917];
/** A beat before each step's part of the demo plays, to read its title. */
const DEMO_DELAY_MS = 350;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export type SavedView = { center: [number, number]; zoom: number };

export function Tutorial({
  team,
  friend,
  map,
  level,
  where,
  onChrome,
  onFinish,
}: {
  team: Team;
  /** Who invited you (then it's their team), right after making an account. */
  friend?: string;
  map: CanvasMap | null;
  level: number;
  /** Where you are, if known. */
  where: () => { lng: number; lat: number } | null;
  /** Whether the game's own buttons should show (they make way for the demo). */
  onChrome: (show: boolean) => void;
  /** Done: `start` if they chose to start drawing; `back` is the view from before the tutorial. */
  onFinish: (start: boolean, back: SavedView | null) => void;
}) {
  const [index, setIndex] = useState(0);
  const id = STEPS[index];
  const rival: Team = team === 'red' ? 'blue' : 'red';
  const others = TEAMS.filter((other) => other !== team).map((other) => t(TEAM_NAMES[other]));
  const T = t(TEAM_NAMES[team]);

  const startView = useRef<SavedView | null>(null);
  if (!startView.current && map?.isReady()) startView.current = map.view();
  const scene = useRef<DemoScene | null>(null);
  /** Whether the demo was put where you really are. */
  const [located, setLocated] = useState(true);
  const locatedRef = useRef(true);
  const demoOn = useRef(false);
  const [replays, setReplays] = useState(0);
  const [flooded, setFlooded] = useState(false);

  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const youTag = useRef<HTMLDivElement>(null);
  const rivalTag = useRef<HTMLDivElement>(null);
  const loopTag = useRef<HTMLDivElement>(null);

  const finish = useCallback(
    (start: boolean) => {
      if (demoOn.current) map?.endReplay();
      demoOn.current = false;
      onFinish(start, startView.current);
    },
    [map, onFinish],
  );
  const next = () => (index < STEPS.length - 1 ? setIndex(index + 1) : finish(false));
  const back = () => setIndex(Math.max(1, index - 1));

  // The game's buttons show only when a step points at one.
  useEffect(() => onChrome(!!SPOTS[id]), [id]);
  useEffect(() => () => onChrome(true), []);
  // Leaving for good: take the demo off the map.
  useEffect(
    () => () => {
      if (demoOn.current) map?.endReplay();
      demoOn.current = false;
    },
    [map],
  );

  // Keyboard: arrows to move between steps, Escape to skip.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft' && index > 1) back();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  useEffect(() => primary.current?.focus({ preventScroll: true }), [id]);

  /** Room on screen for the demo: all but the card (and the top bar's height). */
  const demoPad = (): Pad => {
    const r = card.current?.getBoundingClientRect();
    const h = window.innerHeight;
    const narrow = window.innerWidth <= 720;
    return { top: 56, left: narrow ? 20 : 60, right: narrow ? 20 : 60, bottom: r ? Math.max(40, h - r.top + 18) : h * 0.45 };
  };

  /** The demo goes where you are; else where the map shows a place; else an example spot. */
  const placeDemo = (): DemoScene => {
    const here = where();
    let at: Cell;
    if (here) at = lngLatToCell(here.lng, here.lat, level);
    else {
      const v = map!.view();
      const [lng, lat] = v.zoom >= 12 ? v.center : EXAMPLE_SPOT;
      at = lngLatToCell(lng, lat, level);
    }
    setLocated(!!here);
    locatedRef.current = !!here;
    return demoScene(at, team, rival);
  };

  // The demo: each map step plays its part, the walker (your dot) moving along, and the labels
  // following the map.
  useEffect(() => {
    if (!map) return;
    if (!MAP_STEPS.has(id)) {
      if (demoOn.current) {
        map.endReplay();
        // The dot stays where you are; an example spot's goes.
        if (!locatedRef.current) map.setMe(null);
      }
      demoOn.current = false;
      return;
    }
    const part = id as 'you' | 'move' | 'take' | 'loop';
    let raf = 0;
    let begun = 0;
    let lastMs = -1;
    let lastWalker = '';
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!map.isReady()) return;
      startView.current ??= map.view();
      if (!demoOn.current) {
        scene.current ??= placeDemo();
        const s = scene.current;
        const far = Math.abs(map.view().zoom - 17) > 3;
        map.startReplay(s.plan);
        map.showCells(s.box, demoPad(), reducedMotion() ? 0 : far ? 2600 : 900);
        demoOn.current = true;
        lastMs = -1;
      }
      const s = scene.current!;
      const { from, to } = s.parts[part];
      if (!begun) begun = now + DEMO_DELAY_MS;
      const ms = reducedMotion() ? to : Math.min(to, from + Math.max(0, now - begun));
      if (ms !== lastMs) {
        if (lastMs < s.closeAt && ms >= s.closeAt && ms - lastMs < 250) buzz([18, 40, 28]);
        setFlooded(ms >= s.floodedAt - 150);
        map.showReplay(ms);
        lastMs = ms;
      }
      const w = s.walker(ms);
      const wKey = `${w.x.toFixed(3)},${w.y.toFixed(3)},${w.heading},${w.drawing}`;
      if (wKey !== lastWalker) {
        const [lng, lat] = map.cellToLngLat(w.x, w.y);
        map.setMe({ lng, lat, accuracy: 0, team, drawing: w.drawing, heading: w.heading });
        lastWalker = wKey;
      }
      // Labels on the map.
      const put = (el: HTMLDivElement | null, x: number, y: number) => {
        if (!el) return;
        const p = map.cellToScreen(x, y);
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      };
      put(youTag.current, w.x, w.y);
      put(rivalTag.current, s.rivalLabel.x, s.rivalLabel.y);
      put(loopTag.current, s.loopLabel.x, s.loopLabel.y);
    };
    raf = requestAnimationFrame(tick);
    // A new window size: the demo is fitted to it again.
    const refit = () => scene.current && map.showCells(scene.current.box, demoPad(), 0);
    window.addEventListener('resize', refit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', refit);
    };
  }, [id, map, replays]);

  // Steps pointing at a button: where it is.
  const [spot, setSpot] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    const sel = SPOTS[id];
    if (!sel) return setSpot(null);
    const measure = () => setSpot(document.querySelector(sel)?.getBoundingClientRect() ?? null);
    measure();
    const later = setTimeout(measure, 250); // after the buttons fade back in
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(later);
      window.removeEventListener('resize', measure);
    };
  }, [id]);

  const teamStyle = {
    '--team': `var(--${team})`,
    '--team-ink': `var(--on-${team})`,
    '--team-text': `var(--${team}-text)`,
  } as CSSProperties;
  const mosaic = useMemo(() => mosaicSquares(), []);

  if (id === 'welcome') {
    return (
      <div className="tour tour-welcome" style={teamStyle} role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <div className="tour-mosaic" aria-hidden>
          {mosaic.map((m, i) => (
            <span key={i} style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.size, height: m.size, opacity: m.alpha, animationDelay: `${m.delay}ms, ${m.delay + 600}ms` }} />
          ))}
        </div>
        <div className="tour-welcome-body">
          <div className="tour-badge" aria-hidden>
            <span />
          </div>
          <p className="tour-kicker">{t('Welcome to paper.irl')}</p>
          <h1 id="tour-title">{t('You’re on Team {team}', { team: T })}</h1>
          <p className="tour-lead">
            {friend && <b>{t('{friend} invited you, so you’re on the same team.', { friend })} </b>}
            {t('{team} is racing {others} to color the real world, one pixel at a time. Here’s how to play: it takes about 30 seconds.', {
              team: T,
              others: listText(others, t),
            })}
          </p>
          <button ref={primary} className="tour-cta" onClick={next}>
            {t('Show me how')}
          </button>
          <button className="tour-skip-link" onClick={() => finish(false)}>
            {t('Skip, I’ll figure it out')}
          </button>
          <p className="tour-fine">
            {friend
              ? t('Once you’ve drawn {n} pixels, you and {friend} both get {xp} XP.', { n: INVITE_PIXELS, friend, xp: FRIEND_XP })
              : t('New players join the team with the fewest players, to keep things even.')}
          </p>
        </div>
      </div>
    );
  }

  const spotSel = SPOTS[id];
  const h = typeof window === 'undefined' ? 800 : window.innerHeight;
  // Under a button at the bottom (Start drawing), the card sits above it.
  const cardStyle: CSSProperties | undefined = spot && spotSel && spot.top > h / 2 ? { bottom: Math.round(h - spot.top + 14) } : undefined;
  const filledText = scene.current ? `+${pixelsText(scene.current.filled)}` : '';
  const step = index; // 1…7
  const steps = STEPS.length - 1;

  return (
    <div className={`tour tour-${id}${spotSel ? ' tour-spotlit' : ''}`} style={teamStyle}>
      {id === 'safety' && <div className="tour-scrim" />}
      {spotSel && spot && (
        <button
          className="tour-spot"
          style={{ left: spot.left - 6, top: spot.top - 6, width: spot.width + 12, height: spot.height + 12 }}
          onClick={() => (id === 'go' ? finish(true) : next())}
          aria-label={id === 'go' ? t('Start drawing') : t('Next')}
          tabIndex={-1}
        />
      )}
      {spotSel && !spot && <div className="tour-scrim" />}

      {/* Labels that follow the demo on the map. */}
      <div ref={youTag} className={`tour-pin you${id === 'you' ? ' on' : ''}`} aria-hidden>
        <span className="tour-ring" />
        <span className="tour-tag">{t('You')}</span>
      </div>
      <div ref={rivalTag} className={`tour-pin rival ${rival}${id === 'take' ? ' on' : ''}`} aria-hidden>
        <span className="tour-tag">{t('Team {team}', { team: t(TEAM_NAMES[rival]) })}</span>
      </div>
      <div ref={loopTag} className={`tour-pin loop${id === 'loop' && flooded ? ' on' : ''}`} aria-hidden>
        <span className="tour-tag big">{filledText}</span>
      </div>

      <div ref={card} className="tour-card" style={cardStyle} role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <div className="tour-top">
          <div className="tour-progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step} aria-label={t('Step {n} of {total}', { n: step, total: steps })}>
            {STEPS.slice(1).map((s, i) => (
              <span key={s} className={i < step ? 'done' : ''} />
            ))}
          </div>
          <button className="tour-skip" onClick={() => finish(false)}>
            {t('Skip')}
          </button>
        </div>
        <div key={id} className="tour-body">
          <StepContent id={id} team={team} rival={rival} located={located} flooded={flooded} filledText={filledText} />
        </div>
        <div className="tour-actions">
          {id === 'go' ? (
            <>
              <button className="tour-secondary" onClick={() => finish(false)}>
                {t('Look around first')}
              </button>
              <button ref={primary} className="tour-next" onClick={() => finish(true)}>
                <IconWalk />
                {t('Start drawing')}
              </button>
            </>
          ) : (
            <>
              <button className="tour-back" onClick={back} disabled={step <= 1}>
                {t('Back')}
              </button>
              {MAP_STEPS.has(id) && id !== 'you' && (
                <button className="tour-again" onClick={() => setReplays((n) => n + 1)} aria-label={t('Watch again')} title={t('Watch again')}>
                  <IconReplay />
                </button>
              )}
              <button ref={primary} className="tour-next" onClick={next}>
                {t('Next')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StepContent({
  id,
  team,
  rival,
  located,
  flooded,
  filledText,
}: {
  id: StepId;
  team: Team;
  rival: Team;
  located: boolean;
  flooded: boolean;
  filledText: string;
}) {
  const T = t(TEAM_NAMES[team]);
  /** Your team's color in a text, in that color. */
  const inColor = { team: T, color: (words: ReactNode) => <b className="tour-team">{words}</b> };
  switch (id) {
    case 'you':
      return (
        <>
          <h2 id="tour-title">{t('This is you')}</h2>
          <p>
            {t('Your dot follows you around the real world, and only you can see it. Other players only see which team colored each pixel, never who.')}
            {!located && ` ${t('(Here it’s on an example street until your device shares where you are.)')}`}
          </p>
        </>
      );
    case 'move':
      return (
        <>
          <h2 id="tour-title">{t('Move to draw')}</h2>
          <p>
            {rich('Tap <b>Start drawing</b> and get going: walk, run, cycle or ride as a passenger. Every pixel you pass turns <color>{team}</color>.', inColor)}
          </p>
        </>
      );
    case 'take':
      return (
        <>
          <h2 id="tour-title">{t('Paint over other teams')}</h2>
          <p>
            {rich('Cross Team {rival}’s pixels, or anyone else’s, and they turn <color>{team}</color>. They can win them back the same way, so keep an eye on your turf.', {
              ...inColor,
              rival: t(TEAM_NAMES[rival]),
            })}
          </p>
          <ColorHelp />
        </>
      );
    case 'loop':
      return (
        <>
          <h2 id="tour-title">{t('Close a loop')}</h2>
          <p>
            {rich('Get back to your color and everything inside turns <color>{team}</color> at once. Your earlier trails and your teammates’ count too, and a loop can be any size: a block, a park, a whole town.', inColor)}
          </p>
          <p className={`tour-gain${flooded ? ' on' : ''}`} aria-live="polite">
            {flooded ? t('{pixels} for Team {team}!', { pixels: filledText, team: T }) : ' '}
          </p>
        </>
      );
    case 'board':
      return (
        <>
          <h2 id="tour-title">{t('Climb the leaderboards')}</h2>
          <p>{t('See who holds the most in your neighborhood, city, country and the whole world. You earn achievements and level up as you play.')}</p>
        </>
      );
    case 'safety':
      return (
        <>
          <h2 id="tour-title">{t('Before you head out')}</h2>
          <ul className="tour-list">
            <li>
              <span className="tour-li-icon" aria-hidden>
                <IconAlert />
              </span>
              <span>
                {canDrawInBackground
                  ? rich('<b>Put your phone away</b> if you like: paper.irl keeps drawing with the screen locked, until you tap Stop.')
                  : rich('<b>Keep paper.irl open</b> with the screen on. Drawing pauses if you switch apps or lock your phone.')}
              </span>
            </li>
            <li>
              <span className="tour-li-icon" aria-hidden>
                <IconEye />
              </span>
              <span>{rich('<b>Watch where you’re going</b>, not your phone.')}</span>
            </li>
            <li>
              <span className="tour-li-icon" aria-hidden>
                <IconCar />
              </span>
              <span>{rich('<b>In a car, let a passenger hold the phone.</b> Never use it while driving.')}</span>
            </li>
          </ul>
        </>
      );
    case 'go':
      return (
        <>
          <h2 id="tour-title">{t('You’re ready')}</h2>
          <p>
            {rich('Tap <b>Start drawing</b> whenever you’re out and about, and watch your trail turn <color>{team}</color>. You can see this tour again from your profile.', inColor)}
          </p>
        </>
      );
    default:
      return null;
  }
}

const iconBase = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const IconEye = () => (
  <svg {...iconBase}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const IconCar = () => (
  <svg {...iconBase}>
    <path d="M5 16V11l2-5h10l2 5v5" />
    <path d="M3 16h18v3H3z" />
    <circle cx="7.5" cy="19" r="1.5" />
    <circle cx="16.5" cy="19" r="1.5" />
  </svg>
);

/** The squares drifting behind the welcome: the same every time (a fixed pseudo-random sequence). */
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
