import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { cellSizeMeters, gridToLngLat, lngLatToCell, type Cell } from '../../shared/grid';
import {
  BOARD_SCOPES,
  isUnsaved,
  noLogin,
  PERIODS,
  TEAMS,
  TEAM_NAMES,
  type AreaMap,
  type AreaScope,
  type AuthResult,
  type BoardScope,
  type ChunkRuns,
  type DrawStatus,
  type DrawnStep,
  type EditTuple,
  type FillEvent,
  type Friend,
  type FriendNews,
  type FriendsChange,
  type Invites,
  type Leaderboard,
  type LocationStatus,
  type Period,
  type PlayerStats,
  type ServerConfig,
  type Team,
  versionBefore,
} from '../../shared/protocol';
import { takenText, type LostPiece } from '../../shared/alerts';
import { onAlerts, useAlerts, type AlertNote, type NoticeKind } from './alerts';
import { api, clearToken, getToken, setToken, type Area, type Invited, type ServerError } from './api';
import { CanvasMap, LIVE_MIN_ZOOM, type AreaProps } from './canvasMap';
import { homeCountry } from './homeCountry';
import { hintFor, isNew, isStill, STILL_AFTER_MS, type Later } from './coach';
import countriesUrl from '../../shared/countries.json?url';
import { DevPanel } from './DevPanel';
import { LanguageLink } from './Display';
import { drawingPicture, DrawingThumb } from './drawingPicture';
import { ACHIEVEMENTS, earned, FRIEND_XP, INVITE_PIXELS } from '../../shared/levels';
import { planReplay, sameMoment, type ReplayPlan } from '../../shared/replay';
import { localDay, localZone, streakOn } from '../../shared/streak';
import { celebrationText, levelLine } from './Levels';
import { canReadContacts } from './contacts';
import { FriendsPanel, useFriends } from './FriendList';
import { invite, inviteOffer } from './Friends';
import { canTakeInvitations, keptInvitation, onInvitation } from './invitation';
import { AtHomeCard, HintBubble } from './Hints';
import { Flame, IconAlert, IconBell, IconBoard, IconClose, IconFriends, IconLocate, IconPause, IconPlay, IconRefresh, IconReplay, IconShare, IconStop, IconWalk, Logo, TeamChip } from './icons';
import { KeepCard, KeepForm } from './KeepLand';
import { tryKeychain } from './keptLogin';
import { Onboarding } from './Onboarding';
import { confirmEmailOnce, ResetPassword, takeEmailLink } from './EmailLinks';
import { MeetTeam, StartCard } from './Start';
import { InvitedModal, inviterIs, inviterOf, onTeamText } from './TeamChoice';
import { Tutorial, type SavedView } from './Tutorial';
import { LeaderboardPanel, ProfilePanel, Standings, TeamScore, type BoardState } from './Panels';
import { lossPlace, lossPlan } from './lossReplay';
import { freeRoom, useLoops } from './useLoops';
import { SettingsPanel } from './Settings';
import { isHidden } from './blocked';
import { allowLocation, isRough, useLocation, type GeoState } from './useLocation';
import { askForCompass, useHeading } from './useHeading';
import { LocationHelp } from './LocationHelp';
import {
  addSteps,
  addWalks,
  afterRecorded,
  clearTrip,
  extendTrail,
  holdFix,
  isTripOf,
  lateFixes,
  lessWalk,
  loadTrip,
  RESUME_MAX_MS,
  saveTrip,
  STOPPED_TEXT,
  type Fix,
  type Recorded,
  type SavedTrip,
  type Walk,
} from './trip';
import { canDrawInBackground, handOver, showOnLockScreen, startRecording, stopRecording, takeRecorded } from './backgroundTrip';
import { APP_VERSION, appReady, askForRating, buzz, canAskForRating, canReadSettings, canShare, isApp, keepScreenOn, SERVER, share, tap, viewOnly } from './native';
import { GetApp, GetAppButton } from './GetApp';
import { useGone } from './gone';
import { ratingAsked, ratingDue } from './rating';
import { cancelReminder, canRemind, remind } from './reminder';
import { leaveSheet } from './Sheet';
import { useStatusBar } from './statusBar';
import { lang, locale, pageLink, t, useLang } from './lang';
import { rich } from './rich';
import { canSetSiriPhrase } from './siriPhrase';
import { hasStartShortcut, onStartAsked } from './startShortcut';
import { startupMark, startupTry } from './startupLog';
import { useColorBlind } from './teamColors';
import { teamStyle } from './TeamScreen';
import { distanceText, hourText, howFar, loopsText, num, pixelsText, placeText } from './text';
import { canSignInInApp, forThisDevice } from './appSignIn';

type Panel = null | { kind: 'leaderboard' } | { kind: 'profile'; username: string } | { kind: 'settings' } | { kind: 'friends'; from: 'profile' | 'leaderboard' } | { kind: 'location' };
type Toast = { id: number; text: string; tone: 'ok' | 'info' | 'error' };
/** Achievements just earned, a new level, or a streak that grew. */
type Celebration = { id: number; title: string; text: string; flame?: boolean };
/** What a card offers after drawing, one thing at a time: a kind of notification, or inviting a friend. */
type Offer = NoticeKind | 'friend';
/** Land another team took, told while playing (`at` null), or shown on the map after tapping the alert (`replay`: there is one, seen or not). */
type LandCard = { text: string; at: number | null; replay?: 'new' | 'seen' };
/** A time-lapse playing: `pos` is how far into it (ms; see shared/replay.ts). `loss`: of your land being taken (see lossReplay.ts). */
type Replay = { plan: ReplayPlan; loaded: Lapse; pos: number; playing: boolean; loss?: Loss };
type Loss = { pieces: LostPiece[]; mine: Team; text: string };
/** The part of the map it is of, in squares of `step` pixels a side (`asked`: as asked for; the server's may be bigger). */
type Lapse = { area: Area; asked: number; step: number };
/** What you drew, once it is over: a card shows it, to share (`rows`: its shape, once the server has told; empty: it doesn't have it; `where`: the cell you ended in). */
type Done = { trip: number; team: Team; at: number; rows: string[] | null; where: { x: number; y: number } | null };
/** The server reuses a leaderboard's count for 10 seconds: this long after a drawing, the new one is in. */
const RECOUNT_MS = 11_000;
/** Coming back to the game this long after, that card is old news. */
const DONE_FOR_MS = 30 * 60_000;
/** Fewer pixels than this without closing a loop get a short message, not a card. */
const worthCard = (w: Walk) => w.painted >= 10 || w.loops > 0;
const NO_WALK: Walk = { painted: 0, meters: 0, loops: 0 };
/** Held-back fixes are sent this many at a time, each lot drawn before the next goes. */
const HELD_BATCH = 200;
/** Asked from outside the app to start drawing, it's tried again for this long when the connection turns out to be gone. */
const ASK_AGAIN_MS = 30_000;
/** A link from one of the game's emails that opened this page (taken out of the address). */
const EMAIL_LINK = takeEmailLink();

const SIM_KEY = 'paperirl.sim';
const SCOPE_KEY = 'paperirl.scope';
const PERIOD_KEY = 'paperirl.period';
/** Set once the server has counted that the app was opened on this phone for the first time. */
const OPENED_KEY = 'paperirl.opened';
/** With the whole globe on screen, how long the map's credits stay open (OpenStreetMap asks for at least five seconds). */
const CREDIT_MS = 8000;
/** With a time-lapse open, it's loaded for another part of the map once that has been still this long. */
const LAPSE_WAIT_MS = 250;
/** The scale ("1 pixel ≈ 15 m") shows from this zoom on. */
const SCALE_MIN_ZOOM = 15.5;
/** The leaderboard area last picked ("nearby" was the name of the neighbourhood board). The website starts with the world. */
const savedScope = (): BoardScope => {
  if (viewOnly) return 'world';
  const s = localStorage.getItem(SCOPE_KEY);
  return s === 'nearby' ? 'hood' : BOARD_SCOPES.includes(s as BoardScope) ? (s as BoardScope) : 'hood';
};
const savedPeriod = (): Period => {
  if (viewOnly) return 'all';
  const p = localStorage.getItem(PERIOD_KEY);
  return PERIODS.includes(p as Period) ? (p as Period) : 'all';
};
/** The area on the map a leaderboard is for, if it's for one. */
const areaOf = (s: BoardScope): AreaScope | null => (s === 'world' || s === 'friends' ? null : s);
type BBox = [number, number, number, number];
type Outline = GeoJSON.Polygon | GeoJSON.MultiPolygon;
type AreaFeature = GeoJSON.Feature<Outline, AreaProps>;
type Country = GeoJSON.Feature<GeoJSON.MultiPolygon, { id: string; name: string; size: number }>;

const bboxOf = (polys: number[][][][]): BBox => {
  let w = 180, s = 90, e = -180, n = -90;
  for (const p of polys) for (const [x, y] of p[0]) (w = Math.min(w, x)), (e = Math.max(e, x)), (s = Math.min(s, y)), (n = Math.max(n, y));
  return [w, s, e, n];
};
const overlaps = (a: BBox, b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const inRing = (x: number, y: number, ring: number[][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** Country borders (shipped with the game), loaded the first time the Country tab is opened. */
let countriesLoad: Promise<Country[]> | null = null;
const loadCountries = () =>
  (countriesLoad ??= fetch(countriesUrl)
    .then((r) => r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, { id: string; name: string }>>)
    .then((fc) =>
      fc.features.map((f) => {
        const [w, s, e, n] = bboxOf(f.geometry.coordinates);
        return { ...f, properties: { ...f.properties, size: (e - w) * (n - s) } };
      }),
    )
    .catch((e) => {
      countriesLoad = null;
      throw e;
    }));

/** The part of a country to show: the piece you are in, or else its biggest piece (not every island). */
function countryBox(countries: Country[], id: string, near: [number, number] | null): BBox | undefined {
  const parts = countries.filter((c) => c.properties.id === id).flatMap((c) => c.geometry.coordinates);
  if (!parts.length) return undefined;
  const here = near && parts.find((p) => inRing(near[0], near[1], p[0]));
  if (here) return bboxOf([here]);
  return parts.map((p) => bboxOf([p])).sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
}
const FIT_MAX_ZOOM: Record<AreaScope, number> = { hood: 16, city: 13, country: 9 };
/** The areas with pixels in them, most pixels first. */
function drawnIn(scores: AreaMap['scores']): string[] {
  const total = (id: string) => TEAMS.reduce((n, t) => n + scores[id][t], 0);
  return Object.keys(scores)
    .filter((id) => total(id) > 0)
    .sort((a, b) => total(b) - total(a));
}
/** The team holding the most pixels in an area ('' for none, or a tie at the top). */
function leaderOf(scores: Record<Team, number> | undefined): Team | '' {
  if (!scores) return '';
  const top = Math.max(...TEAMS.map((t) => scores[t]));
  const leaders = TEAMS.filter((t) => scores[t] === top);
  return top > 0 && leaders.length === 1 ? leaders[0] : '';
}
/** What the app drew while it was in the background (`more`: and the rest is being drawn in now). */
const lockedWalkText = (w: Walk, more: boolean) =>
  t('While Paper.irl was in the background: {what}.', { what: drewText(w) }) + (more ? ` ${t('Drawing in the rest.')}` : '');
/** "1,284 pixels · 976 m · 1 loop" */
const drewText = (w: Walk) => `${pixelsText(w.painted)} · ${howFar(w)}`;
const teamText = (team: Team) => t('Team {team}', { team: t(TEAM_NAMES[team]) });
/** "40 seconds", "3 minutes", "1 hour 5 minutes" */
function awayText(seconds: number) {
  if (seconds < 60) return t('{n} {n|second|seconds}', { n: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutesText(minutes);
  return t('{n} {n|hour|hours}', { n: Math.floor(minutes / 60) }) + (minutes % 60 ? ` ${minutesText(minutes % 60)}` : '');
}
const minutesText = (n: number) => t('{n} {n|minute|minutes}', { n });
/** For a trip that was cut off: "Drawing stopped when Paper.irl closed 3 minutes ago (120 pixels · 800 m so far). Carry on with this trip?" */
function resumeText({ at, walk }: SavedTrip, stoppedFirst: boolean) {
  const time = awayText(Math.max(1, Math.round((Date.now() - at) / 1000)));
  const drew = `${pixelsText(walk.painted)} · ${distanceText(walk.meters)}`;
  const sofar = walk.painted || walk.meters ? ` (${t('{what} so far', { what: drew })})` : '';
  return stoppedFirst
    ? rich('<b>Drawing stopped</b> {time} ago{sofar}. Carry on with this trip?', { time, sofar })
    : rich('<b>Drawing stopped</b> when Paper.irl closed {time} ago{sofar}. Carry on with this trip?', { time, sofar });
}

/** The update screen's details if this app is older than the server works with (ServerConfig.app), else null. */
function updateNeeded(c: ServerConfig): { storeUrl: string | null } | null {
  const min = c.app?.minVersion;
  return APP_VERSION && min && versionBefore(APP_VERSION, min) ? { storeUrl: c.app?.storeUrl ?? null } : null;
}

/** The first time the app is opened on a phone, the server counts it. (Nothing about the phone or who has it is sent.) */
function countOpening() {
  if (!APP_VERSION || localStorage.getItem(OPENED_KEY)) return;
  const done = () => localStorage.setItem(OPENED_KEY, '1');
  if (getToken()) done(); // (someone who was playing before this was counted)
  else api.opened().then(done, () => {}); // (or the next time)
}

/** Today's day number (see shared/streak.ts), also once midnight has passed with the game open. */
function useToday(): number {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const look = () => setToday(localDay());
    const timer = setInterval(look, 30_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return today;
}

export function App() {
  const language = useLang(); // (in another one, everything here is drawn again)
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [configError, setConfigError] = useState(false);
  /** This app is older than the server works with (see ServerConfig.app): its App Store page, if given. */
  const [outdated, setOutdated] = useState<{ storeUrl: string | null } | null>(null);
  const [token, setTok] = useState<string | null>(getToken());
  /** Logging in to an account they have (or signing up for one): the screen for it is open. */
  const [loggingIn, setLoggingIn] = useState(false);
  /** Someone new meets their team. `located`: the game may use their location (else that is asked for next). */
  const [meet, setMeet] = useState<{ team: Team; friend?: Friend; located: boolean } | null>(null);
  /** Drawing starts as soon as the server is there for it. */
  const [startSoon, setStartSoon] = useState(false);
  /** Adding a login to an account that has none (KeepLand.tsx): the card that offers it, or one of its forms. */
  const [keep, setKeep] = useState<null | 'card' | 'login' | 'name'>(null);
  /** Someone who hasn't signed in wants to, from a panel: the card with the ways to. */
  const keepAccount = () => {
    setPanel(null);
    setKeep('card');
  };
  /** On the website: the pop-up with where to get the app is open. */
  const [getApp, setGetApp] = useState(false);
  /** The map can't be shown here at all. */
  const [noMap, setNoMap] = useState(false);
  /** The map is loading the pixels in view / the borders of the open leaderboard's areas (see .map-loading). */
  const [pixelsLoading, setPixelsLoading] = useState(false);
  const [bordersLoading, setBordersLoading] = useState(false);
  const [me, setMe] = useState<PlayerStats | null>(null);
  /** Playing without having signed in: only this phone can get back into the account. */
  const unsaved = !!me?.account && isUnsaved(me.account);
  /** A password reset link this page was opened with, until it's used or put away. */
  const [resetLink, setResetLink] = useState(EMAIL_LINK?.kind === 'reset' ? EMAIL_LINK.link : null);
  const [world, setWorld] = useState<Leaderboard | null>(null);
  const [board, setBoard] = useState<{ key: string; board: Leaderboard } | null>(null);
  /** An area picked on the map (its board shows instead of the one for where you are). */
  const [picked, setPicked] = useState<{ scope: AreaScope; id: string } | null>(null);
  /** The areas you are in, from the boards for where you are. */
  const [myArea, setMyArea] = useState<Partial<Record<AreaScope, { id: string; bbox?: BBox }>>>({});
  const [areaData, setAreaData] = useState<(Omit<AreaMap, 'areas'> & { areas: Omit<AreaMap['areas'][number], 'geometry'>[] }) | null>(null);
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [mapMoves, setMapMoves] = useState(0);
  const [boardState, setBoardState] = useState<BoardState>('loading');
  const [pickedScope, setScope] = useState<BoardScope>(savedScope);
  // (Friends are for whoever plays: after logging out, say, there's the world.)
  const scope = pickedScope === 'friends' && !token ? 'world' : pickedScope;
  const [period, setPeriod] = useState<Period>(savedPeriod);
  const [connected, setConnected] = useState(false);
  const gone = useGone(connected);
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [zoom, setZoom] = useState(2);
  /** Zoomed out to the globe, with the dark space around it behind the phone's clock. */
  const [space, setSpace] = useState(true);
  useStatusBar(space ? 'dark' : 'map');
  /** The cell you are in, as the server last confirmed it (null: not known, or refused: see hereError). */
  const [here, setHere] = useState<Cell | null>(null);
  const [hereError, setHereError] = useState('');
  /** Drawing is on: every move you make colors your trail. */
  const [drawing, setDrawing] = useState(false);
  const [walk, setWalk] = useState<Walk>(NO_WALK);
  /** The trip that was being drawn when the page went away (phones reload pages they put away), if any. */
  const [savedTrip] = useState(loadTrip);
  /**
   * A trip that can be carried on (a card offers it), up to RESUME_MAX_MS after it was last drawing.
   * In the app, that's known once what it recorded meanwhile is in (see the effect for it below).
   */
  const [resumable, setResumable] = useState<SavedTrip | null>(() =>
    !canDrawInBackground && savedTrip && Date.now() - savedTrip.at <= RESUME_MAX_MS ? savedTrip : null,
  );
  /** In the app, a trip it went on recording while the page was closed: that carries on by itself. */
  const [autoResume, setAutoResume] = useState<SavedTrip | null>(null);
  // Fixes taken while drawing that the server hasn't had (the connection was down, or the app was in
  // the background), and the last one it did have: they are sent as soon as it can have them, so the
  // whole route is drawn (see trip.ts).
  const trip = useRef(savedTrip?.trip ?? 0);
  const held = useRef<Fix[]>(savedTrip?.held ?? []);
  const lastSent = useRef<Fix | null>(savedTrip?.last ?? null);
  /**
   * While set, fixes are held back, not sent: what the app recorded in the background is being taken,
   * and goes first (the server draws fixes in the order they come, and skips ones older than the last).
   */
  const holdBack = useRef(canDrawInBackground);
  /** The app is recording this trip for while it's in the background (backgroundTrip.ts). */
  const [inBackground, setInBackground] = useState(false);
  /** When a walk recorded in the background was last drawn in (then no "back online" message). */
  const drainedAt = useRef(0);
  /** The last loop shown filling in on the map (see useLoops.ts). */
  const loopSeen = useRef(savedTrip?.loop ?? 0);
  /** The trail being drawn since the last loop closed, highlighted on the map (see extendTrail). */
  const trail = useRef<number[][]>([]);
  const [trailVersion, setTrailVersion] = useState(0);
  const setTrail = (t: number[][]) => {
    trail.current = t;
    setTrailVersion((v) => v + 1);
  };
  /** Set when you come back to Paper.irl after it was in the background while drawing. */
  const [paused, setPaused] = useState<{ id: number; seconds: number } | null>(null);
  /** Why the last move drew nothing (location too rough), while drawing. */
  const [note, setNote] = useState('');
  /** While drawing, the map keeps you in the middle (until you move the map yourself). */
  const [follow, setFollow] = useState(true);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  /**
   * How to play, running (for this team): from your profile, or by itself for someone new (`first`, with
   * whether they let the app use their location), who goes on to draw after it.
   */
  const [tour, setTour] = useState<{ team: Team; first?: { located: boolean } } | null>(null);
  /** Whether the game's buttons show while it runs (they make way for its demo). */
  const [tourChrome, setTourChrome] = useState(true);
  const [sim, setSim] = useState<{ lat: number; lng: number } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(SIM_KEY) ?? 'null');
    } catch {
      return null;
    }
  });

  // Testing tools: the server offers them in development,
  // and setting your location by hand to the accounts it names (`canSetLocation`).
  const devEnabled = !!config?.devLocationAllowed || !!me?.canSetLocation;
  // (Not behind the update screen of an app too old to play, nor before someone new wants to draw.)
  const [geo, refreshGeo] = useLocation(!!token && !outdated && (!meet || meet.located), devEnabled ? sim : null, (fix) => {
    // (Too small a move to count: only your dot goes along, and the map with it.)
    const { drawing, follow, replay, tour } = live.current;
    if (!replay && !tour && cm.current?.wander(fix) && drawing && follow) cm.current.follow(fix.lng, fix.lat);
  });
  const heading = useHeading(!!token && !outdated);

  const mapEl = useRef<HTMLDivElement>(null);
  const creditEl = useRef<HTMLDivElement>(null);
  const cm = useRef<CanvasMap | null>(null);
  const socket = useRef<Socket | null>(null);
  const subs = useRef<string[]>([]);
  /** The live connection was there before, so the map may show pixels from then. */
  const everConnected = useRef(false);
  const flewHome = useRef(false);

  // Latest values for map and socket callbacks.
  const live = useRef({ here, me, geo, replay, drawing, zoom, walk, resumable, autoResume, follow, tour, panel });
  live.current = { here, me, geo, replay, drawing, zoom, walk, resumable, autoResume, follow, tour, panel };

  const say = useCallback((text: string, tone: Toast['tone'] = 'info') => setToast({ id: Date.now(), text, tone }), []);
  useEffect(appReady, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 3200 : 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Your streak as it stands today. */
  const today = useToday();
  const streak = streakOn(me?.streak, today);

  // ---- alerts (see alerts.ts): another team takes your land, your streak is about to end… ----
  const alerts = useAlerts(token, !!config?.app.alerts, !!me?.isAdmin);
  const [landCard, setLandCard] = useState<LandCard | null>(null);
  /** After drawing, a card offers this. */
  const [offer, setOffer] = useState<Offer | null>(null);
  /** (Someone who plays with a friend already knows how, and nobody is asked before they know the game.) */
  const canOffer = (o: Offer) =>
    o !== 'friend' ? alerts.canOffer(o) : canShare && inviteOffer.open() && !me?.progress?.friends && (me?.progress?.painted ?? 0) >= INVITE_PIXELS;
  /** Drawing has stopped by itself since the app opened (or was cut off by it closing). */
  const cutOff = useRef(false);
  /** The trip a card offers to carry on with had stopped by itself before the app closed. */
  const [stoppedFirst, setStoppedFirst] = useState(false);
  const nextOffer = (): Offer | null =>
    cutOff.current && canOffer('stopped')
      ? 'stopped'
      : canOffer('land')
        ? 'land'
        : streak.days > 1 && canOffer('streak')
          ? 'streak'
          : canOffer('friend')
            ? 'friend'
            : null;
  const [alertsBusy, setAlertsBusy] = useState(false);
  const turnOnAlerts = async (kind: NoticeKind) => {
    setAlertsBusy(true);
    try {
      const now = await alerts.turnOn(kind);
      if (now === 'on') say(kind === 'streak' ? t('The reminder is on.') : t('Notifications are on.'), 'ok');
      else setPanel({ kind: 'settings' }); // (which says how to allow them)
      setOffer(null);
    } catch (e) {
      say((e as Error).message, 'error');
    } finally {
      setAlertsBusy(false);
    }
  };
  /** The card's Invite. (Once they have sent one, it isn't offered again: the profile has the button.) */
  const inviteFriend = async () => {
    if (!me) return;
    try {
      if (!(await invite(me.username, config))) return;
      inviteOffer.close();
      setOffer(null);
    } catch {
      say(t('Couldn’t open the share sheet. Try again.'), 'error');
    }
  };
  /** An alert that was tapped, to show what it is about once the game is up: where your land was taken, or a player. */
  const [alertTapped, setAlertTapped] = useState<AlertNote | null>(null);
  useEffect(() => {
    // (The others have nothing to show: a reminder's Start drawing is right there.)
    const tapped = (a: AlertNote) => (a.kind === 'land' || a.kind === 'friend' || a.player) && setAlertTapped(a);
    // (About friends, the game hears by itself: see the 'friends' event.)
    const received = (a: AlertNote) => a.kind !== 'friend' && (a.kind === 'land' ? setLandCard({ text: a.title, at: null }) : say(`${a.title}.`, 'ok'));
    return onAlerts({ tapped, received });
  }, [say]);

  // ---- a friend's link opened the app (see invitation.ts) ----
  /** Whose it was, for the account they make. */
  const [invitedBy, setInvitedBy] = useState(token ? null : keptInvitation.get);
  const tokenNow = useRef(token);
  tokenNow.current = token;
  useEffect(
    () =>
      onInvitation((friend) => {
        const token = tokenNow.current;
        if (!token) {
          keptInvitation.keep(friend);
          return setInvitedBy(friend);
        }
        // They have an account: until they have drawn, they can still pick that friend's team or another one. (If not, the server says why.)
        api.inviter(friend, token).then(
          (found) => tokenNow.current === token && setInvited({ friend: found, busy: false, error: '' }),
          (e: Error) => say(e.message),
        );
      }),
    [say],
  );
  /** Whose it was, for someone who has an account: they are asked which team they want. */
  const [invited, setInvited] = useState<{ friend: Friend; busy: boolean; error: string } | null>(null);
  /** They have said who invited them, and picked a team. (It comes over the live connection too, once that is there.) */
  const friendJoined = (now: Invites) => {
    setMe((m) => m && { ...m, team: now.team });
    setMeet((m) => m && { ...m, team: now.team, friend: inviterIs(now) });
    setFriendNews((n) => n + 1);
  };
  const pickTeam = async (apart: boolean) => {
    if (!invited || !token) return;
    setInvited({ ...invited, busy: true, error: '' });
    try {
      const now = await api.joinFriend(token, { friend: invited.friend.username, apart });
      if (tokenNow.current !== token) return;
      friendJoined(now);
      setInvited(null);
      say(onTeamText(now), 'ok');
    } catch (e) {
      setInvited({ ...invited, busy: false, error: (e as Error).message });
    }
  };

  /** Short messages come up above whatever is at the bottom of the screen (.toast in styles.css). */
  const bottom = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const watch = new ResizeObserver(() => document.documentElement.style.setProperty('--bottom-h', `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // ---- achievements, levels and streaks ----
  // Whenever your counts come back from the server, anything newly earned is celebrated.
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const seen = useRef<{ user: string; ids: Set<string>; level: number; last: number; friends: number } | null>(null);
  /** News about your friends, and who you invited, counted; and the last one you got XP for playing with. */
  const [friendNews, setFriendNews] = useState(0);
  const friends = useFriends(token, connected, friendNews);
  /** Who your friends are, for their leaderboard. */
  const friendKeys = scope === 'friends' ? friends.list?.friends.map((p) => p.key).sort().join() : '';
  const lastFriend = useRef<string | null>(null);
  useEffect(() => {
    if (!me?.progress) return;
    const ids = new Set(earned(me.progress).map((a) => a.id));
    const prev = seen.current;
    /** The last day you drew on. */
    const last = me.streak?.last ?? 0;
    const friends = me.progress.friends ?? 0; // (not told by a server from before there were any)
    const user = me.key ?? me.username; // (a username can change)
    seen.current = { user, ids, level: me.level, last, friends };
    if (!prev || prev.user !== user) return; // what you had when you arrived is not news
    const fresh = ACHIEVEMENTS.filter((a) => ids.has(a.id) && !prev.ids.has(a.id));
    const newLevel = me.level > prev.level ? me.level : null;
    const grown = me.streak && last > prev.last && me.streak.days > 1 ? me.streak.days : null;
    const friend = friends > prev.friends ? (lastFriend.current ?? '') : null;
    if (!fresh.length && !newLevel && !grown && friend === null) return;
    setCelebration({ id: Date.now(), ...celebrationText(fresh, newLevel, grown, friend), flame: !!grown });
  }, [me]);
  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(() => setCelebration(null), 6000);
    return () => clearTimeout(timer);
  }, [celebration]);

  // ---- what you just drew, and sharing a picture of it ----
  const [last, setDone] = useState<Done | null>(null);
  const done = worthCard(walk) ? last : null;
  /** The share sheet is open. */
  const [sharing, setSharing] = useState(false);
  // Its shape comes from the server, and again whenever more was drawn in after Stop (a big loop is
  // filled in, or what was held back while offline is sent).
  useEffect(() => {
    if (!done || !token || !connected) return;
    let current = true;
    const show = (rows: (before: string[] | null) => string[] | null) => current && setDone((d) => d && { ...d, rows: rows(d.rows) });
    const timer = setTimeout(() => {
      api.drawing(token, done.trip).then(
        // (Never a picture with a piece missing. The card says how much it was anyway.)
        ({ rows, meters }) => show(() => (meters < walk.meters ? [] : rows)),
        (e: { status?: number }) => e.status === 404 && show((before) => before ?? []),
      );
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [done?.trip, token, connected, walk]);
  // And your place in the neighbourhood you ended in: at once, and again when the server has counted anew.
  const [place, setPlace] = useState<{ of: string; text: string | null } | null>(null);
  const placeOf = done && token ? `${done.trip}|${token}` : null;
  const placeLine = place && place.of === placeOf ? place.text : null;
  useEffect(() => {
    const where = done?.where;
    if (!placeOf || !where || !connected) return;
    const ctrl = new AbortController();
    const load = () =>
      api.leaderboard('hood', 'all', where, token, ctrl.signal).then(
        (board) => !ctrl.signal.aborted && setPlace({ of: placeOf, text: placeText(board) }),
        () => {}, // (the card does without)
      );
    const soon = setTimeout(load, 200);
    const recounted = setTimeout(load, RECOUNT_MS);
    return () => {
      ctrl.abort();
      clearTimeout(soon);
      clearTimeout(recounted);
    };
  }, [placeOf, connected, walk]);
  useEffect(() => {
    if (!last) return;
    const back = () => document.visibilityState === 'visible' && Date.now() - last.at > DONE_FOR_MS && setDone(null);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [last]);
  const shareDrawing = async () => {
    if (!done?.rows?.length || !me || sharing) return;
    setSharing(true);
    try {
      const picture = drawingPicture({ rows: done.rows, team: done.team, username: me.username, walk });
      if (await share({ title: t('My drawing on Paper.irl'), image: picture.toDataURL('image/png').split(',')[1] })) setDone(null);
    } catch {
      say(t('Couldn’t open the share sheet. Try again.'), 'error');
    } finally {
      setSharing(false);
    }
  };

  // ---- Apple's rating pop-up, after a good drawing (see rating.ts) ----
  const [rateSoon, setRateSoon] = useState(false);
  // Once nothing else is going on: what it brought has been read, and only the map is open.
  const calm = !drawing && !panel && !replay && !tour && !celebration && !landCard && !sharing && !keep;
  const showsDone = !!done;
  useEffect(() => {
    if (!rateSoon || !calm) return;
    const timer = setTimeout(() => {
      setRateSoon(false);
      if (document.visibilityState !== 'visible') return; // (the next good one, then)
      void askForRating().then((ok) => ok && ratingAsked());
    }, showsDone ? 12_000 : 4000); // (time to share it first)
    return () => clearTimeout(timer);
  }, [rateSoon, calm, showsDone]);

  // ---- bootstrap ----
  useEffect(() => {
    // The server may still be starting (or restarting): keep trying instead of giving up.
    let stopped = false;
    let timer = 0;
    const load = () =>
      api.config().then(
        (c) => {
          if (stopped) return;
          startupMark('server answered');
          startupMark(`the app's Google and Apple sign-in: ${canSignInInApp ? 'there' : 'missing'}`);
          startupMark(`the app's rating pop-up: ${canAskForRating ? 'there' : 'missing'}`);
          startupMark(`the app's share sheet: ${canShare ? 'there' : 'missing'}`);
          startupMark(`the app's phone settings: ${canReadSettings ? 'there' : 'missing'}`);
          startupMark(`the app's reminder: ${canRemind ? 'there' : 'missing'}`);
          startupMark(`the app's invitations: ${canTakeInvitations ? 'there' : 'missing'}`);
          startupMark(`the app's contacts: ${canReadContacts ? 'there' : 'missing'}`);
          startupMark(`the app's Start drawing shortcut: ${hasStartShortcut ? 'there' : 'missing'}`);
          startupMark(`the app's own words for Siri: ${canSetSiriPhrase ? 'there' : 'missing'}`);
          startupTry("the iPhone's Keychain", tryKeychain);
          setConfigError(false);
          // An app too old for this server asks to be updated, and the game doesn't start.
          const old = updateNeeded(c);
          if (old) return setOutdated(old);
          setConfig(forThisDevice(c));
          countOpening();
        },
        () => {
          if (stopped) return;
          startupMark('server not reached; trying again');
          setConfigError(true);
          timer = window.setTimeout(load, 2000);
        },
      );
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  /** From now on, this device plays as this account. */
  const enter = (r: AuthResult) => {
    setToken(r.token);
    setTok(r.token);
    keptInvitation.forget();
    setInvitedBy(null);
    setInvited(null);
    setMe(null);
    setHere(null);
    setHereError('');
    setLoggingIn(false);
    setKeep(null);
  };
  const signOut = useCallback(() => {
    if (token) api.logout(token);
    alerts.forget();
    cancelReminder();
    setLandCard(null);
    setOffer(null);
    setRateSoon(false);
    setDone(null);
    clearToken();
    setTok(null);
    setMe(null);
    setDrawing(false);
    stopRecording();
    setInBackground(false);
    clearTrip();
    setResumable(null);
    setAutoResume(null);
    holdBack.current = false;
    held.current = [];
    lastSent.current = null;
    setPanel(null);
    setHere(null);
    setHereError('');
    flewHome.current = false;
    setMeet(null);
    setTour(null);
    setStartSoon(false);
    setKeep(null);
    setAtHome(false);
  }, [token, alerts.forget]);

  // ---- your username: you can change it, and so can whoever looks after the game ----
  /** The one you last asked for on this phone. */
  const asked = useRef<string | null>(null);
  /** If your username is another one now, says so, and your open profile stays open. */
  const followName = useCallback(({ username, account }: Pick<PlayerStats, 'username' | 'account'>) => {
    const before = live.current.me?.username;
    if (!before || before === username) return;
    if (username === asked.current) say(t('Your username is now {name}.', { name: username }), 'ok');
    else say(account?.nameLocked ? t('The game’s owner changed your username to {name}.', { name: username }) : t('Your username was changed to {name}.', { name: username }));
    setPanel((p) => (p?.kind === 'profile' && p.username === before ? { ...p, username } : p));
  }, []);
  const changeName = async (to: string) => {
    if (!token) return;
    asked.current = to;
    const now = await api.changeUsername(token, to);
    // (Usually the live connection has brought it already: see 'me'.)
    followName(now);
    setMe((m) => m && { ...m, ...now });
  };

  useEffect(() => {
    if (!token) return;
    api.me(token).then(setMe, (e: ServerError) => {
      if (e.status === 401) signOut(); // (there's no such account any more)
    });
  }, [token]);

  // A link to confirm an email: it works whoever is logged in here (or nobody). The account's new
  // email comes over the socket if it's this one.
  useEffect(() => {
    if (EMAIL_LINK?.kind !== 'confirm') return;
    let gone = false;
    confirmEmailOnce(EMAIL_LINK.link).then(
      (r) => !gone && say(t('Email confirmed: {email}', { email: r.email }), 'ok'),
      (e: Error) => !gone && say(e.message, 'error'),
    );
    return () => {
      gone = true;
    };
  }, [say]);

  useEffect(() => {
    if (viewOnly) return;
    localStorage.setItem(SCOPE_KEY, scope);
    localStorage.setItem(PERIOD_KEY, period);
  }, [scope, period]);

  // ---- map ----
  useEffect(() => {
    if (!config || !mapEl.current) return;
    const m = new CanvasMap(mapEl.current, creditEl.current, config, {
      onZoom: (z) => {
        setZoom(z);
        setSpace(m.spaceOnTop());
      },
      onVisibleChunks: (keys) => {
        subs.current = keys;
        socket.current?.emit('subscribe', { keys });
      },
      onCellClick: (cell, z) => handleCellClick(cell, z),
      onAreaClick: (id) => handleAreaClick(id),
      onMoveEnd: () => {
        setMapMoves((n) => n + 1);
        setSpace(m.spaceOnTop());
      },
      onUserMove: () => setFollow(false),
      onLoading: setPixelsLoading,
    });
    cm.current = m;
    (window as unknown as { __paperirl: CanvasMap }).__paperirl = m; // for browser tests
    // For someone who isn't playing (yet), and on the website, it opens on the whole globe, above the
    // card at the bottom, turned to the side their clock is set for (about where they are, without
    // asking). The game flies to where you are once it knows.
    const visiting = !getToken();
    const card = document.querySelector('.guest-bar, .start-card')?.getBoundingClientRect().top ?? window.innerHeight;
    const whole = {
      toward: [-new Date().getTimezoneOffset() / 4, 25] as [number, number],
      padding: { top: 64, bottom: window.innerHeight - card + 12, left: 12, right: 12 },
    };
    m.init(visiting ? whole : undefined).catch((e: unknown) => {
      console.error(e);
      setNoMap(true);
    });
    const credit = visiting && setTimeout(() => m.closeCredit(), CREDIT_MS);
    return () => {
      if (credit) clearTimeout(credit);
      m.destroy();
      cm.current = null;
    };
  }, [config]);

  // Color-blind mode, switched on or off: the map shows its colors and shapes (see teamColors.ts).
  const colorBlind = useColorBlind();
  useEffect(() => cm.current?.setColors(), [colorBlind]);
  useEffect(() => cm.current?.setLanguage(), [language]);
  // (Someone starts to play: the card is gone.)
  useEffect(() => {
    if (token) cm.current?.unpad();
  }, [token]);

  // ---- realtime ----
  useEffect(() => {
    if (!config) return;
    // Visitors connect without a token: they see live pixels and boards, but cannot draw. (Each time
    // it connects, the server is told the time zone the phone is in by then: streaks go by its days.
    // And the language, for what the server says: it connects again when that changes.)
    const auth = (tell: (data: object) => void) => tell({ lang: lang(), ...(token && { token, zone: localZone() }) });
    const opts = { auth, transports: ['websocket', 'polling'] };
    const s = SERVER ? io(SERVER, opts) : io(opts);
    socket.current = s;
    let connectedBefore = false;
    s.on('connect', () => {
      setConnected(true);
      // We may have missed changes while offline, or between two connections (another account, or language).
      if (everConnected.current) cm.current?.reload();
      else if (subs.current.length) s.emit('subscribe', { keys: subs.current });
      everConnected.current = true;
      if (connectedBefore) {
        // The server may have been updated meanwhile (it restarts to update), past what this app
        // works with: then the update screen takes over. A walk being drawn is kept, to carry on
        // with once the app is updated.
        if (APP_VERSION) {
          api.config().then((c) => {
            const old = updateNeeded(c);
            if (!old) return;
            persistTrip();
            setDrawing(false);
            setOutdated(old);
            setConfig(null);
          }, () => {});
        }
      }
      connectedBefore = true;
      // A new connection: turn drawing back on for the trip, and send what the server missed (the
      // location effect then sends where you are, as soon as `connected` is set).
      if (live.current.drawing) s.emit('draw', { on: true, trip: trip.current });
      void sendHeld(s).then((sent) => {
        if (sent > 1 && live.current.drawing && Date.now() - drainedAt.current > 60_000) say(t('Back online. Drawing the path you took while offline.'), 'ok');
        void loops.look();
      });
    });
    s.on('disconnect', (reason) => {
      setConnected(false);
      // The server only hangs up on purpose when this device was signed out elsewhere
      // (e.g. a password change). Reconnecting re-checks the session; if it is gone,
      // 'connect_error: unauthorized' below signs this device out.
      if (reason === 'io server disconnect') s.connect();
    });
    s.on('connect_error', (e) => {
      // (Unless this device plays as another account by now: the one before is gone then, see bringAlong on the server.)
      if (token && e.message === 'unauthorized' && getToken() === token) signOut();
    });
    s.on('runs', (update: ChunkRuns) => cm.current?.applyRuns(update));
    // A loop was filled in (just before its pixels come): it floods in on the map.
    s.on('fill', (ev: FillEvent) => {
      if (ev.mine) loops.closed(ev);
      else cm.current?.fill(ev);
      if (ev.mine && !document.hidden) buzz([18, 40, 28]);
    });
    s.on('fillDone', ({ id }: { id: number }) => cm.current?.fillDone(id));
    s.on('me', (m: PlayerStats) => {
      followName(m);
      setMe((prev) => ({ ...m, account: m.account ?? prev?.account }));
    });
    s.on('friend', ({ username, counted, apart }: FriendNews) => {
      setFriendNews((n) => n + 1);
      if (counted) lastFriend.current = username; // (your new count comes next, and is celebrated)
      else if (username) say(t('{name} joined your team!', { name: username }), 'ok');
      else if (apart) say(t('{name} joined with your invitation, on Team {team}!', { name: apart.username, team: t(TEAM_NAMES[apart.team]) }), 'ok');
    });
    s.on('friends', (change: FriendsChange) => {
      setFriendNews((n) => n + 1);
      if (!change.username || isHidden(change)) return;
      const name = change.username;
      say(change.now === 'asks' ? t('{name} wants to be your friend.', { name }) : t('{name} accepted your friend request!', { name }), 'ok');
    });
    s.on('leaderboard', (l: Leaderboard) => setWorld(l));
    s.on('overview', () => cm.current?.refreshOverview());
    s.on('loopFilled', ({ filled }: { filled: number }) => {
      if (!filled) return say(t('Your big loop is filled in. Everything inside was already your team’s.'));
      setWalk((w) => ({ ...w, painted: w.painted + filled, loops: w.loops + 1 }));
      say(t('Your big loop is filled in: {pixels}!', { pixels: pixelsText(filled) }), 'ok');
    });
    return () => {
      s.close();
      socket.current = null;
      setConnected(false);
    };
  }, [token, config, language]);

  /**
   * Saves the trip in progress on this device, so it can carry on after a reload (see trip.ts). Not
   * drawing: the trip that can be carried on, with what it has still to send.
   */
  const persistTimer = useRef(0);
  const persistTrip = useCallback(() => {
    clearTimeout(persistTimer.current);
    persistTimer.current = 0;
    const { me, drawing, walk, resumable, autoResume } = live.current;
    const waiting = resumable ?? autoResume;
    if (drawing && me) saveTrip({ user: me.username, key: me.key, at: Date.now(), trip: trip.current, walk, held: held.current, last: lastSent.current, trail: trail.current, loop: loopSeen.current });
    else if (waiting) saveTrip({ ...waiting, held: held.current, last: lastSent.current, loop: loopSeen.current });
  }, []);
  /** persistTrip within a second (fixes can come back by the hundred). */
  const persistSoon = useCallback(() => {
    if (!persistTimer.current) persistTimer.current = window.setTimeout(persistTrip, 1000);
  }, []);

  // Report our position to the server. While drawing is on, it colors the trail from the last one.
  // `late`: a fix held back while offline (see trip.ts), sent now with how long ago it was taken.
  const sendFix = useCallback(
    (fix: Fix, late: boolean) =>
      new Promise<LocationStatus | null>((resolve) => {
        const s = socket.current;
        // A fix from the trip being drawn that the server didn't get is held, for when it's back.
        const keep = () => {
          if (!fix.trip || fix.trip !== trip.current) return;
          held.current = holdFix(held.current, fix, lastSent.current?.t ?? 0);
          persistSoon();
        };
        // (While held-back fixes are being sent, a new one waits its turn after them.)
        if (!s?.connected || (!late && sendingHeld.current)) {
          keep();
          return resolve(null);
        }
        s.timeout(15_000).emit(
          'location',
          { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, simulated: fix.simulated || undefined, ...(late && { age: Math.max(0, Date.now() - fix.t) }) },
          (err: Error | null, r: LocationStatus) => {
            if (err) {
              keep();
              return resolve(null);
            }
            if (r.ok && fix.trip && fix.trip === trip.current && fix.t > (lastSent.current?.t ?? 0)) {
              lastSent.current = fix;
              let sent = 0;
              while (sent < held.current.length && held.current[sent].t <= fix.t) sent++;
              if (sent) held.current = held.current.slice(sent);
              persistSoon();
            }
            // (Where you were a while ago is not news: only what it drew is, counted by sendHeld.)
            if (late) return resolve(r);
            if (r.ok) {
              setHere((prev) => (prev && prev.x === r.x && prev.y === r.y ? prev : { x: r.x, y: r.y }));
              setHereError('');
              if (r.drawn) countDrawn([r.drawn], true);
            } else {
              setHere(null);
              setHereError(isRough(fix) ? '' : r.reason); // (the app says more about those)
            }
            resolve(r);
          },
        );
      }),
    [],
  );
  /**
   * Adds what fixes drew to this trip, and says so when they closed a loop (`now`: just walked, not
   * sent late; `quiet`: not saying so, as what the app drew in the background is summed up instead).
   */
  const countDrawn = (steps: DrawnStep[], now: boolean, quiet = false) => {
    if (!steps.length) return;
    if (live.current.drawing) {
      const path = steps.reduce(extendTrail, trail.current);
      if (path !== trail.current) setTrail(path);
    }
    const add = addSteps(NO_WALK, steps);
    if (add.painted || add.meters) setWalk((w) => addSteps(w, steps));
    if (now) setNote(steps[steps.length - 1].note ?? '');
    if (quiet) return;
    let loops = 0, filled = 0, filling = 0;
    for (const d of steps) {
      loops += d.loops ?? 0;
      filled += d.filled ?? 0;
      filling += d.filling ?? 0;
    }
    if (filling) say(t('Big loop closed! Filling in about {pixels}…', { pixels: pixelsText(filling) }), 'ok');
    else if (filled) say(t('Loop closed! {pixels} filled in.', { pixels: pixelsText(filled) }), 'ok');
    else if (loops) say(t('Loop closed. Everything inside was already your team’s.'));
  };
  const sendLocation = useCallback(
    (g: GeoState) =>
      g.status !== 'ok' || g.stale || holdBack.current || !getToken()
        ? Promise.resolve(null)
        : sendFix({ lat: g.lat, lng: g.lng, accuracy: g.accuracy, simulated: g.simulated, t: Date.now(), trip: live.current.drawing ? trip.current : 0 }, false),
    [],
  );
  /**
   * Sends the fixes held back (while offline, or recorded by the app in the background), in order,
   * from the last one the server had: what was walked meanwhile is drawn. (If you stopped drawing
   * meanwhile, drawing is on just for them.) A lot at a time, each drawn before the next goes; a fix
   * that doesn't get an answer is held again, for the next time. How many it sent.
   */
  const sendingHeld = useRef(false);
  const sendHeld = async (s: Socket): Promise<number> => {
    if (sendingHeld.current || holdBack.current) return 0;
    sendingHeld.current = true;
    let sent = 0;
    try {
      for (let first = true; s.connected && !holdBack.current; first = false) {
        const drawingNow = live.current.drawing;
        // (Each lot starts with the last fix the server had, so the line goes on from it.)
        const late = lateFixes(held.current, lastSent.current, Date.now(), drawingNow);
        if (!late.length || (!first && late.length === 1 && late[0] === lastSent.current)) break;
        const lot = late.slice(0, HELD_BATCH);
        const upTo = lot[lot.length - 1].t;
        held.current = held.current.filter((h) => h.t > upTo);
        persistSoon();
        if (!drawingNow) s.emit('draw', { on: true, trip: trip.current });
        const answers = await Promise.all(lot.map((f) => sendFix(f, true)));
        if (!drawingNow && !live.current.drawing) s.emit('draw', { on: false });
        countDrawn(answers.flatMap((r) => (r?.ok && r.drawn ? [r.drawn] : [])), false);
        sent += lot.length;
        if (answers.includes(null)) break;
      }
    } finally {
      sendingHeld.current = false;
    }
    return sent;
  };
  /** Sends what is held back, then where you are now (held back meanwhile). */
  const catchUp = () => {
    const s = socket.current;
    if (!s?.connected) return;
    void sendHeld(s).then(() => {
      const g = live.current.geo;
      if (g.status === 'ok') void sendLocation(g);
      void loops.look();
    });
  };
  /** The loops you close, shown whole as they fill in, and the ones you missed when you're back. */
  const loops = useLoops({
    map: cm,
    token,
    trip,
    seen: loopSeen,
    free: !panel && !replay && !replayLoading && !tour && !meet && !loggingIn && !resetLink && (!keep || keep === 'card'),
    arrived: () => flewHome.current,
    gathering: () => holdBack.current || sendingHeld.current,
    home: () => (drawing && follow && geo.status === 'ok' ? [geo.lng, geo.lat] : null),
  });
  const geoKey = geo.status === 'ok' ? `${geo.lat},${geo.lng},${geo.accuracy},${geo.simulated},${!!geo.stale}` : geo.status;
  useEffect(() => {
    if (geo.status !== 'ok') {
      setHere(null);
      return;
    }
    // (Offline, a fix taken while drawing is held for when the connection is back.)
    const send = () => void sendLocation(geo);
    send();
    // Keep the server's idea of where you are fresh (and, while drawing, the trail joined up when
    // standing still, so it doesn't start a new stretch).
    const timer = setInterval(send, 45_000);
    return () => clearInterval(timer);
  }, [connected, geoKey]);

  /** The refresh button: a fresh fix from the device, sent to the server, and the map follows. */
  const [refreshing, setRefreshing] = useState(false);
  const refreshLocation = async () => {
    if (refreshing) return;
    setRefreshing(true);
    const g = await refreshGeo();
    if (g.status !== 'ok') {
      setRefreshing(false);
      if (g.status === 'denied') setPanel({ kind: 'location' });
      else if (g.status === 'locating') say(t('Couldn’t get a fresh location yet. Try again in a moment (it is quicker outdoors).'), 'error');
      else say(t('Location is unavailable on this device.'), 'error');
      return;
    }
    const r = await sendLocation(g);
    setRefreshing(false);
    if (!r) return say(t('Reconnecting… try again in a moment.'), 'error');
    if (!r.ok) return say(r.reason, 'error');
    setFollow(true);
    cm.current?.flyTo(g.lng, g.lat);
    say(t('Location updated.'), 'ok');
  };

  /** Location help's Try again: a fresh fix (which also asks again, where the browser still may). */
  const retryLocation = async () => {
    const g = await refreshGeo();
    if (g.status !== 'ok' || isRough(g)) return false;
    void sendLocation(g);
    return true;
  };
  /** Location is too rough to draw with (see isRough)... */
  const rough = geo.status === 'ok' && isRough(geo);
  /** ...and stays that way: there's something to do about it. */
  const [tooRough, setTooRough] = useState(false);
  useEffect(() => {
    if (!rough) return setTooRough(false);
    const timer = setTimeout(() => setTooRough(true), 5000);
    return () => clearTimeout(timer);
  }, [rough]);
  // Once location works (from the help, or turned on in the settings meanwhile), the help goes.
  const helpOpen = panel?.kind === 'location';
  useEffect(() => {
    if (!helpOpen || geo.status !== 'ok' || rough) return;
    setPanel(null);
    setFollow(true);
    cm.current?.flyTo(geo.lng, geo.lat);
    say(live.current.drawing ? t('Location is on. Drawing where you go.') : t('Location is on. Tap Start drawing to draw where you go.'), 'ok');
  }, [helpOpen, geo.status, rough]);
  // Coming back from the phone's settings with the help open, look again.
  useEffect(() => {
    if (!helpOpen) return;
    const back = () => document.visibilityState === 'visible' && void refreshGeo();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [helpOpen]);

  // The first time we know where you are, the map flies there.
  // (Not while the tutorial plays on the map: it flies there when it ends. And someone new gets to see it.)
  useEffect(() => {
    if (here && !flewHome.current && cm.current && geo.status === 'ok' && !tour && !meet) {
      flewHome.current = true;
      const { lng, lat } = geo;
      setTimeout(() => cm.current?.bringHome(lng, lat), 300);
    }
  }, [here, tour, meet]);

  /** Counts the times it was asked for: only the last one plays. */
  const lossRuns = useRef(0);
  /** Takes the map to the land in your last alert, and plays how it was taken. */
  const showLostLand = async () => {
    if (!token || !config) return;
    const flew = flewHome.current;
    flewHome.current = true; // (the map isn't to go to where you are now)
    const run = ++lossRuns.current;
    try {
      const { alert } = await api.alerts.last(token);
      setLandCard(null);
      if (!alert) return;
      setPanel(null);
      if (boardMap.current) cm.current?.dropWorld(); // (the map goes to that land, not back to where it was)
      if (live.current.replay) stopReplay();
      setFollow(false);
      const text = takenText(alert.taken, t, alert.friends);
      const place = lossPlace(alert.replay, alert);
      setLandCard({ text, at: alert.at, replay: place ? 'new' : undefined });
      if (!place) {
        const [lng, lat] = gridToLngLat(alert.x + 0.5, alert.y + 0.5, config.gridLevel);
        return cm.current?.flyTo(lng, lat);
      }
      setReplayLoading(true);
      // (Not if a finger on the map stopped it, or something else came up: the card plays it.)
      const still = () => run === lossRuns.current && !live.current.replay && !live.current.panel && !live.current.tour;
      if (!(await cm.current?.showPlace(place.box, freeRoom)) || !still()) return;
      const got = await loadLapse();
      const mine = live.current.me?.team;
      if (!got || !mine || !still()) return;
      playLoss(got, { pieces: place.pieces, mine, text });
      setLandCard((c) => c && { ...c, replay: 'seen' });
    } catch (e) {
      flewHome.current = flew;
      say((e as Error).message, 'error');
    } finally {
      if (run === lossRuns.current) setReplayLoading(false);
    }
  };
  /** Plays it in the part of the map that was loaded, from the start or (`from`) from where another part had got to. */
  const playLoss = ({ edits, loaded }: { edits: EditTuple[]; loaded: Lapse }, loss: Loss, from?: Replay) => {
    const { plan, before } = lossPlan(loss.pieces, loaded.area, loaded.step, loss.mine, edits);
    const pos = from ? samePlace(from, plan, loaded.step) : 0;
    cm.current?.startReplay(plan, loaded.step, pos, before);
    setReplay({ plan, loaded, pos, playing: from?.playing ?? true, loss });
  };
  useEffect(() => {
    if (!alertTapped || !token || !config || tour) return;
    setAlertTapped(null);
    if (alertTapped.kind === 'friend') {
      if (live.current.replay) stopReplay();
      return setPanel({ kind: 'friends', from: 'profile' });
    }
    if (!alertTapped.player) return void showLostLand();
    if (live.current.replay) stopReplay();
    setPanel({ kind: 'profile', username: alertTapped.player });
  }, [alertTapped, token, config, tour]);

  // You, on the map: your position, the pixel you are on, and which way you are facing.
  // (The tutorial moves the dot itself while it runs.)
  useEffect(() => {
    if (tour) return;
    cm.current?.setMe(
      token && me && geo.status === 'ok' && !replay
        ? { lat: geo.lat, lng: geo.lng, accuracy: geo.accuracy, team: me.team, drawing, heading }
        : null,
      true,
    );
  }, [geoKey, me?.team, drawing, heading, token, !!replay, config, tour]);

  // The trail you are drawing, highlighted (not during a time-lapse or the tour, which use the map).
  useEffect(() => {
    cm.current?.setTrail(drawing && !replay && !tour ? trail.current : null);
  }, [trailVersion, drawing, !!replay, tour, config]);

  // While drawing, the map keeps you in the middle.
  useEffect(() => {
    if (drawing && follow && geo.status === 'ok' && !replay && !tour) cm.current?.follow(geo.lng, geo.lat);
  }, [drawing, follow, geoKey, !!replay, tour]);

  // Keep the screen on while drawing: phones stop sending your location once it goes dark. (Not while
  // the app records the trip in the background: it goes on drawing with the screen locked.)
  useEffect(() => (drawing && !inBackground ? keepScreenOn() : undefined), [drawing, inBackground]);

  // Phones stop running a page that is in the background (another app, or the screen locked), so on
  // a web page drawing pauses there: coming back, say so, and how long it was away. The app records
  // the walk meanwhile, and draws it in when the page is back.
  useEffect(() => {
    if (!drawing) return;
    let hiddenAt = 0;
    if (document.hidden) {
      // (iOS closed the page while the phone was locked, and it has opened again there.)
      hiddenAt = Date.now();
      if (inBackground) holdBack.current = true;
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        if (inBackground) {
          // The app sends the walk from here on, starting with what the server hasn't had yet.
          holdBack.current = true;
          handOver(trip.current, held.current, lastSent.current);
        }
        persistTrip(); // the phone may close the page while it is away
      } else if (hiddenAt) {
        const seconds = Math.round((Date.now() - hiddenAt) / 1000);
        hiddenAt = 0;
        if (inBackground) return void takeBackground();
        if (seconds >= 3) setPaused({ id: Date.now(), seconds });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // Closing or leaving the page while drawing asks first (where the browser allows it).
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, [drawing, inBackground]);
  // While the app records it, the lock screen shows the drawing too, and how it is going.
  useEffect(() => {
    if (drawing && inBackground && me) showOnLockScreen(trip.current, walk, me.team);
  }, [drawing, inBackground, walk, me?.team, colorBlind, language]);
  /**
   * Back from the background, in the app: what it drew meanwhile counts toward the trip, and what it
   * recorded and couldn't send is drawn in now, before anything newer.
   */
  const takeBackground = async () => {
    const r = await takeRecorded();
    // (Gone again meanwhile: it goes on holding back.)
    holdBack.current = document.visibilityState === 'hidden';
    if (r && r.trip === trip.current && live.current.drawing) {
      ({ held: held.current, last: lastSent.current } = afterRecorded(held.current, lastSent.current, r));
      countDrawn(r.drawn, false, true);
      persistTrip();
      sayRecorded(r);
      if (r.stopped) stopDrawing(t(STOPPED_TEXT[r.stopped]));
    }
    catchUp();
  };
  /** Says what the app drew in the background, and whether the rest is being drawn in now. */
  const sayRecorded = (r: Recorded) => {
    const more = r.fixes.length > 2;
    if (more || r.drawn.length) drainedAt.current = Date.now();
    const w = addSteps(NO_WALK, r.drawn);
    if (w.painted || w.meters) say(lockedWalkText(w, more), 'ok');
    else if (more) say(t('Drawing in where you went while Paper.irl was in the background.'), 'ok');
  };
  useEffect(() => {
    if (!paused) return;
    const timer = setTimeout(() => setPaused(null), 15_000);
    return () => clearTimeout(timer);
  }, [paused]);

  // ---- drawing ----
  // The trip in progress is saved on this device as it goes (see trip.ts).
  useEffect(() => {
    if (drawing) persistTrip();
  }, [drawing, walk]);
  // On opening: a trip that was being drawn when the page went away. Too long ago to carry on, what it
  // held back is still sent, and then it's done with. In the app, what it recorded meanwhile joins it
  // first; if it is still recording (iOS closed only the page), the trip carries on by itself.
  useEffect(() => {
    if (!canDrawInBackground) {
      if (savedTrip && !resumable) clearTrip();
      return;
    }
    void takeRecorded().then((r) => {
      const saved = savedTrip;
      if (saved && r?.trip === saved.trip) {
        ({ held: held.current, last: lastSent.current } = afterRecorded(held.current, lastSent.current, r));
        const at = Math.max(saved.at, r.fixes[r.fixes.length - 1]?.t ?? 0, r.sent?.t ?? 0);
        // (What the app drew meanwhile counts toward the trip, and its trail.)
        const going = {
          ...saved,
          at,
          held: held.current,
          last: lastSent.current,
          walk: addSteps(saved.walk, r.drawn),
          trail: r.drawn.reduce(extendTrail, saved.trail),
        };
        if (r.recording) {
          saveTrip(going);
          setAutoResume(going); // (it stays held back till then: see below)
        } else {
          holdBack.current = false;
          if (Date.now() - at <= RESUME_MAX_MS) {
            saveTrip(going);
            setResumable(going);
          } else clearTrip();
          if (r.stopped) {
            say(t(STOPPED_TEXT[r.stopped]));
            setStoppedFirst(true);
          }
          offerNotice();
        }
        if (!r.stopped) sayRecorded(r);
        else if (r.fixes.length > 2 || r.drawn.length) drainedAt.current = Date.now();
      } else {
        // (Recording, or recorded, with no trip here to go with it.)
        if (r?.trip) stopRecording();
        holdBack.current = false;
        if (saved && Date.now() - saved.at <= RESUME_MAX_MS) setResumable(saved);
        else if (saved) clearTrip();
        if (saved) offerNotice();
      }
      catchUp();
    });
  }, []);
  // The trip the app went on recording carries on, once the server is there.
  useEffect(() => {
    if (!autoResume || !connected || !me) return;
    setAutoResume(null);
    holdBack.current = false;
    if (!isTripOf(autoResume, me)) {
      stopRecording();
      clearTrip();
      return catchUp();
    }
    // (If it can't carry on just now, the card offers it.)
    setResumable(autoResume);
    startDrawing(autoResume, true);
  }, [autoResume, connected, me?.username]);
  // A trip cut off by a reload can be carried on for a while, then the offer goes.
  useEffect(() => {
    if (!resumable) return;
    const timer = setTimeout(() => {
      setResumable(null);
      clearTrip();
      stopRecording();
    }, Math.max(0, resumable.at + RESUME_MAX_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [resumable]);
  // (Only for the account that was drawing it.)
  useEffect(() => {
    if (me && resumable && !isTripOf(resumable, me)) {
      setResumable(null);
      clearTrip();
      stopRecording();
    }
  }, [me?.username]);

  /**
   * Start drawing, on the first screen: once the game may use their location, someone new gets an account
   * (`invited`: by a friend, on whose team or not), and meets their team.
   */
  const begin = async (invited?: Invited) => {
    askForCompass();
    if (!(devEnabled && sim) && !(await allowLocation())) return setPanel({ kind: 'location' });
    const r = await api.start(invited);
    enter(r);
    setMeet({ team: r.team, friend: inviterOf(r), located: true });
  };
  /** On the screen with their team: how to play comes next, or (`skip`) off they go. */
  const leaveMeet = async (skip: boolean) => {
    if (!meet) return;
    askForCompass();
    const located = meet.located || (await allowLocation());
    setMeet(null);
    if (skip) firstDrawing(located);
    else startTour(me?.team ?? meet.team, { located });
  };
  /** Someone new starts drawing: as soon as the game is connected, or once they allow their location. */
  const firstDrawing = (located: boolean) => (located ? setStartSoon(true) : setPanel({ kind: 'location' }));
  useEffect(() => {
    if (!startSoon || !connected || !me) return;
    setStartSoon(false);
    if (!live.current.drawing) startDrawing(undefined, true);
  }, [startSoon, connected, me]);
  /** Back in an account they had, from one that wasn't saved: what they drew came along (its team's color by now). */
  const goBack = (r: AuthResult) => {
    if (live.current.drawing) endDrawing();
    enter(r);
    setDone((d) => d && { ...d, team: r.team, rows: null });
    say(t('You’re {name} again. What you drew came along.', { name: r.username }), 'ok');
  };

  /**
   * Starts drawing: a new trip, or (`resume`) carrying on one a reload cut off (`auto`: not from a tap).
   * `again`: what to do instead of saying so when the connection turns out to be gone.
   */
  const startDrawing = (resume?: SavedTrip, auto = false, again?: () => void) => {
    if (!auto) askForCompass(); // iPhones ask first, and only from a tap
    if (!auto) tap();
    if (!token) return;
    const s = socket.current;
    if (!s?.connected) return say(t('Reconnecting… try again in a moment.'), 'error');
    if (geo.status === 'denied' || geo.status === 'unavailable') return setPanel({ kind: 'location' });
    if (!resume) {
      trip.current = Date.now();
      held.current = [];
      lastSent.current = null;
    }
    setTrail(resume?.trail ?? []);
    setRateSoon(false);
    setDone(null);
    setResumable(null);
    setAtHome(false);
    setDrawing(true);
    live.current.drawing = true; // (for what runs before the next render)
    // (Carrying on, what was held back and drawn in on opening the page counts too.)
    setWalk((w) => (resume ? addWalks(resume.walk, w) : NO_WALK));
    setPaused(null);
    setNote('');
    setFollow(true);
    s.timeout(10_000).emit('draw', { on: true, trip: trip.current }, (err: Error | null, r: DrawStatus) => {
      if (err || !r.ok) {
        const wanted = live.current.drawing; // (not stopped meanwhile)
        setDrawing(false);
        live.current.drawing = false;
        if (resume) {
          // (Its walk is added again with the next try. Counted twice, it would be longer than the server's.)
          setWalk((w) => lessWalk(w, resume.walk));
          setResumable(resume);
        }
        if (err && wanted && again) return again();
        return say(err ? t('No answer from the server. Try again.') : r.ok ? '' : r.error, 'error');
      }
      if (!live.current.drawing) return; // (stopped meanwhile)
      // In the app, drawing goes on while it's in the background (the phone locked, say).
      const id = trip.current;
      void startRecording(id, token).then((ok) => live.current.drawing && trip.current === id && setInBackground(ok));
      // Carry on from where the trip got to (drawing in anything held back), then start the trail
      // where you are now (pixels under you turn your color straight away).
      if (resume) catchUp();
      const g = live.current.geo;
      if (g.status === 'ok') {
        if (!resume) void sendLocation(g);
        const m = cm.current;
        if (m && live.current.zoom < LIVE_MIN_ZOOM + 2) m.bringHome(g.lng, g.lat);
      }
    });
  };
  /** The trip is over: what you drew stays in sight on a card, to share. */
  const showDrawing = (id: number) => me && setDone({ trip: id, team: me.team, at: Date.now(), rows: null, where: live.current.here });
  /** Not carrying on with a trip that was cut off: it is over, as after Stop. */
  const leaveTrip = (cutOff: SavedTrip) => {
    setResumable(null);
    clearTrip();
    stopRecording();
    const whole = addWalks(cutOff.walk, walk);
    setWalk(whole);
    showDrawing(cutOff.trip);
    afterDrawing(whole);
  };
  /**
   * What comes first once a drawing is over: to someone who hasn't signed in, keeping what they drew; to
   * someone new who didn't get anywhere, a reminder for when they can go out.
   */
  const afterDrawing = (drew: Walk) => {
    if (!worthCard(drew)) setAtHome(canRemind && isNew(me?.progress));
    else if (unsaved) setKeep('card');
  };
  /** Drawing stopped by itself: a card offers to say so with a notification next time (if that's off). */
  const offerNotice = () => {
    cutOff.current = true;
    setOffer('stopped');
  };
  const endDrawing = () => {
    setDrawing(false);
    live.current.drawing = false; // (what is held back is then sent with drawing on just for it)
    setNote('');
    setPaused(null);
    stopRecording();
    setInBackground(false);
    clearTrip();
    setTrail([]);
    socket.current?.emit('draw', { on: false });
    showDrawing(trip.current);
  };
  /** Stops drawing (`message`: why, when it wasn't you). */
  const stopDrawing = (message?: string) => {
    endDrawing();
    afterDrawing(walk);
    if (message) {
      say(message);
      return offerNotice();
    }
    if (!worthCard(walk)) say(walk.painted || walk.meters ? t('Stopped drawing. You drew {what}.', { what: drewText(walk) }) : t('Stopped drawing.'), 'ok');
    if (!walk.painted) return;
    // One question at a time: what they think of the game, or whether they want an alert or a friend.
    const rate = canAskForRating && ratingDue(walk);
    setRateSoon(rate);
    setOffer(rate ? null : nextOffer());
  };

  // ---- the iPhone's Action button, Siri or the Shortcuts app starts drawing (see startShortcut.ts) ----
  /** When it was asked for, until the game is ready for it. */
  const [startAsk, setStartAsk] = useState<{ at: number } | null>(null);
  useEffect(() => onStartAsked(() => setStartAsk({ at: Date.now() })), []);
  /** Starts it as the button here does, whatever is open. False if it can't yet. */
  const startAsked = (ask: { at: number }): boolean => {
    // (Without an account, the first screen is there, with its own Start drawing.)
    if (!token || outdated) return true;
    // Not yet: the server isn't there, what an earlier drawing recorded goes first, or a question is open.
    if (!connected || !me || holdBack.current || sendingHeld.current || loggingIn || resetLink || invited) return false;
    if (drawing) return true; // (it goes on)
    if (meet) {
      void leaveMeet(true);
      return true;
    }
    if (tour) finishTour(false, null);
    if (replay) stopReplay();
    setPanel(null);
    setKeep(null);
    // (The connection may have gone while the app was away, which can show only now: then once more when it's back.)
    const again = () => (Date.now() - ask.at < ASK_AGAIN_MS ? setStartAsk({ ...ask }) : say(t('No answer from the server. Try again.'), 'error'));
    void (devEnabled && sim ? Promise.resolve(true) : allowLocation()).then((allowed) => {
      if (!allowed) return setPanel({ kind: 'location' });
      if (live.current.drawing) return;
      tap();
      startDrawing(undefined, true, again);
    });
    return true;
  };
  const tryAsked = useRef(startAsked);
  tryAsked.current = startAsked;
  useEffect(() => {
    if (!startAsk) return;
    const look = () => {
      if (!tryAsked.current(startAsk)) return;
      clearInterval(timer);
      setStartAsk((a) => (a === startAsk ? null : a));
    };
    const timer = setInterval(look, 200);
    look();
    // (Gone again before it could start: then it doesn't start by surprise later.)
    const away = () => document.visibilityState === 'hidden' && setStartAsk(null);
    document.addEventListener('visibilitychange', away);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', away);
    };
  }, [startAsk]);

  // ---- someone new who is at home: a reminder for when they can go out (see coach.ts) ----
  /** The card for it. */
  const [atHome, setAtHome] = useState(false);
  const still = drawing && canRemind && isNew(me?.progress) && isStill(walk);
  useEffect(() => {
    if (!still) {
      if (live.current.drawing) setAtHome(false); // (off they go)
      return;
    }
    if (tooRough) return; // (maybe they are moving, and it can't be seen)
    const timer = setTimeout(() => document.visibilityState === 'visible' && setAtHome(true), STILL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [still, tooRough]);
  /** Sets the reminder. False if the iPhone doesn't let the game send notifications. */
  const remindLater = async ({ at }: Later) => {
    if (!(await alerts.allow())) return false;
    await remind(at);
    if (live.current.drawing) endDrawing();
    setAtHome(false);
    const time = at.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
    say(localDay(at) === today ? t('See you later! Your reminder comes at {time}.', { time }) : t('See you tomorrow! Your reminder comes at {time}.', { time }), 'ok');
    return true;
  };
  // Once they have drawn something, they don't need it any more.
  const started = !!me?.progress && !isNew(me.progress);
  useEffect(() => {
    if (started) cancelReminder();
  }, [started]);

  // ---- how to play ----
  const startTour = (team: Team, first?: { located: boolean }) => {
    setPanel(null);
    if (boardMap.current) cm.current?.dropWorld(); // (the tutorial moves the map itself)
    if (replay) stopReplay();
    setTourChrome(false);
    setTour({ team, first });
  };
  const finishTour = (start: boolean, back: SavedView | null) => {
    setTour(null);
    setTourChrome(true);
    const g = live.current.geo;
    const m = cm.current;
    if (m && g.status === 'ok') {
      flewHome.current = true;
      setFollow(true);
      m.flyTo(g.lng, g.lat);
    } else if (m && back) m.restoreView(back);
    if (start && tour?.first) return firstDrawing(tour.first.located || g.status === 'ok');
    // (Already drawing, e.g. a trip carried on meanwhile: that trip goes on.)
    if (start && !live.current.drawing) startDrawing();
  };

  // ---- leaderboards, and the areas they rank drawn on the map ----
  const boardOpen = panel?.kind === 'leaderboard';
  // The world, all time, comes live over the socket; every other board is fetched and refreshed.
  const liveWorld = scope === 'world' && period === 'all';
  const areaScope = boardOpen ? areaOf(scope) : null;
  const pickedId = picked && picked.scope === scope ? picked.id : null;
  const boardKey = `${scope}|${period}|${pickedId ?? ''}`;
  // Boards for where you are reload when you move to another ~1 km tile.
  const areaKey = !areaOf(scope) || pickedId ? 'fixed' : here ? `${here.x >> 6}:${here.y >> 6}` : 'none';
  /** Set when a tab is chosen: once its board arrives, the map shows that whole area. */
  const fitNext = useRef<AreaScope | null>(null);
  const hereLngLat = (): [number, number] | null => {
    const at = live.current.here ?? cm.current?.centerCell();
    return at && config ? (gridToLngLat(at.x + 0.5, at.y + 0.5, config.gridLevel) as [number, number]) : null;
  };
  const showArea = async (s: AreaScope, area: Pick<NonNullable<Leaderboard['area']>, 'id' | 'bbox'> | undefined) => {
    if (!area?.id) return;
    setFollow(false);
    const bbox = s === 'country' ? countryBox(await loadCountries(), area.id, hereLngLat()) : area.bbox;
    if (bbox) cm.current?.fitArea(bbox, FIT_MAX_ZOOM[s]);
  };
  useEffect(() => {
    if (!boardOpen || liveWorld || !cm.current) return;
    const ctrl = new AbortController();
    // The website doesn't ask where you are: it starts with the country your time zone is in or, if
    // nobody holds pixels there, the one with the most. (None at all, or no answer: the hint to tap one on the map is there.)
    const pickCountry = async () => {
      const areas = await api.areas('country', 'all', [-180, -85, 180, 85], [], ctrl.signal).catch(() => null);
      if (ctrl.signal.aborted) return;
      const id = areas && (homeCountry(drawnIn(areas.scores)) ?? drawnIn(areas.scores)[0]);
      if (!id) return setBoardState('ready');
      setPicked((p) => (p?.scope === 'country' ? p : { scope: 'country', id }));
      if (fitNext.current !== 'country') return;
      fitNext.current = null;
      showArea('country', { id }).catch(() => {}); // (borders that don't load say so themselves)
    };
    const load = () => {
      let where: { x: number; y: number } | { area: string } | null = null;
      if (pickedId) where = { area: pickedId };
      else if (viewOnly && scope === 'country') return void pickCountry();
      else if (areaOf(scope)) {
        const at = live.current.here ?? cm.current?.centerCell();
        if (!at) return;
        where = at;
      }
      api.leaderboard(scope, period, where, token, ctrl.signal).then(
        (l) => {
          setBoard({ key: boardKey, board: l });
          setBoardState('ready');
          const kind = areaOf(scope);
          if (!kind || pickedId) return;
          const id = l.area?.id ?? null;
          setMyArea((m) =>
            m[kind]?.id === id && m[kind]?.bbox?.join() === l.area?.bbox?.join()
              ? m
              : { ...m, [kind]: id ? { id, bbox: l.area?.bbox } : undefined },
          );
          if (fitNext.current === kind) {
            fitNext.current = null;
            void showArea(kind, l.area);
          }
        },
        // A failed refresh keeps the board that is already showing.
        (e: Error) => e.name !== 'AbortError' && setBoardState((st) => (st === 'ready' ? st : 'error')),
      );
    };
    setBoardState('loading');
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
    // (A friend more or less: another board.)
  }, [boardOpen, liveWorld, scope, period, areaKey, token, pickedId, friendKeys]);
  useEffect(() => {
    if (!boardOpen) setPicked(null);
  }, [boardOpen]);

  // Outlines already downloaded, by "scope:id" (they rarely change).
  const outlines = useRef(new Map<string, { outline: Outline; bbox: BBox }>());
  useEffect(() => {
    if (areaScope !== 'country' || countries) return;
    let left = false;
    setBordersLoading(true);
    loadCountries()
      .then(setCountries, () => say(t('Couldn’t load the country borders.'), 'error'))
      .finally(() => !left && setBordersLoading(false));
    return () => {
      left = true;
    };
  }, [areaScope, countries]);
  // (Another tab, or the leaderboard closed: what was loading for it doesn't matter anymore.)
  useEffect(() => () => setBordersLoading(false), [areaScope]);
  // The areas in view (and their team totals), reloaded when the map moves and every 15 s.
  useEffect(() => {
    if (!areaScope || !cm.current) {
      setAreaData(null);
      return;
    }
    const ctrl = new AbortController();
    let again: ReturnType<typeof setTimeout> | undefined;
    const load = (first = false) => {
      const m = cm.current;
      if (!m) return;
      // (Countries' borders come with the app, and a refresh every 15 s has them on the map already.)
      if (first && areaScope !== 'country') setBordersLoading(true);
      const view = m.viewBounds();
      const prefix = `${areaScope}:`;
      const have = [...outlines.current]
        .filter(([k, v]) => k.startsWith(prefix) && overlaps(v.bbox, view))
        .map(([k]) => k.slice(prefix.length))
        .slice(0, 400);
      api.areas(areaScope, period, view, have, ctrl.signal).then(
        (r) => {
          for (const a of r.areas) if (a.geometry) outlines.current.set(prefix + a.id, { outline: a.geometry, bbox: a.bbox });
          setAreaData({ ...r, areas: r.areas.map(({ geometry: _, ...a }) => a) });
          clearTimeout(again);
          if (areaScope !== 'country') setBordersLoading(!!r.pending);
          if (r.pending) again = setTimeout(load, 4000); // lookups for this view are still running
        },
        () => {
          if (!ctrl.signal.aborted && areaScope !== 'country') setBordersLoading(false);
        },
      );
    };
    const soon = setTimeout(() => load(true), areaScope === 'country' ? 0 : 300);
    const every = setInterval(load, 15_000);
    return () => {
      ctrl.abort();
      clearTimeout(soon);
      clearTimeout(again);
      clearInterval(every);
    };
  }, [areaScope, period, areaScope === 'country' ? 0 : mapMoves]);
  // Draw them: the one showing on the board stands out, and each is filled with the color of the
  // team holding the most pixels there.
  useEffect(() => {
    const m = cm.current;
    if (!m) return;
    if (!areaScope) return m.setAreas(null);
    const data = areaData?.scope === areaScope ? areaData : null;
    const scores = data?.scores ?? {};
    const mine = myArea[areaScope]?.id;
    const selected = pickedId ?? mine;
    const props = (id: string, name: string, size: number): AreaProps => ({
      id,
      name,
      t: leaderOf(scores[id]),
      mine: id === mine,
      selected: id === selected,
      size,
    });
    const features: AreaFeature[] =
      areaScope === 'country'
        ? (countries ?? []).map((c) => ({ type: 'Feature', geometry: c.geometry, properties: props(c.properties.id, c.properties.name, c.properties.size) }))
        : (data?.areas ?? []).flatMap((a) => {
            const o = outlines.current.get(`${areaScope}:${a.id}`);
            const [w, s, e, n] = a.bbox;
            return o ? [{ type: 'Feature' as const, geometry: o.outline, properties: props(a.id, a.name, (e - w) * (n - s)) }] : [];
          });
    m.setAreas(features);
  }, [areaScope, areaData, countries, pickedId, myArea]);
  useEffect(() => () => cm.current?.setAreas(null), []);

  const boardLive = useRef({ boardOpen, scope, myArea });
  boardLive.current = { boardOpen, scope, myArea };
  /** An area tapped on the map: show its leaderboard (or yours again, if it is yours). */
  function handleAreaClick(id: string) {
    const { boardOpen, scope, myArea } = boardLive.current;
    const kind = areaOf(scope);
    if (!boardOpen || !kind) return;
    setPicked(id === myArea[kind]?.id ? null : { scope: kind, id });
  }
  const chooseScope = (s: BoardScope) => {
    setScope(s);
    setPicked(null);
    fitNext.current = areaOf(s);
  };

  const shownBoard: Leaderboard | null = liveWorld
    ? world && { ...world, you: me ? { rank: me.owned ? me.rank : null, value: me.owned } : undefined }
    : board?.key === boardKey
      ? board.board
      : null;
  const shownState: BoardState = liveWorld ? (world ? 'ready' : 'loading') : boardState;
  // The world tab: the map shows the whole world, in the color of the team winning it.
  // It stays just like that behind a player opened from the leaderboard: a map that moves then
  // looks as if it shows where that player is.
  const boardMap = useRef(false);
  boardMap.current = boardOpen || ((panel?.kind === 'profile' || panel?.kind === 'settings' || panel?.kind === 'friends') && boardMap.current);
  const mapForBoard = boardMap.current;
  const worldOpen = mapForBoard && scope === 'world';
  const worldTint = worldOpen && shownBoard?.scope === 'world' ? leaderOf(shownBoard.teams) || null : null;
  const wasWorld = useRef(false);
  useEffect(() => {
    const m = cm.current;
    if (worldOpen) {
      setFollow(false);
      m?.fitWorld(hereLngLat());
    } else if (!(wasWorld.current && m?.leaveWorld(mapForBoard)) && !mapForBoard) {
      // The panel's gone: the map's center back mid screen (see CanvasMap.fitArea).
      m?.unpad();
    }
    wasWorld.current = worldOpen;
  }, [worldOpen, mapForBoard]);
  useEffect(() => {
    cm.current?.setWorldTint(worldTint);
  }, [worldTint]);

  // ---- time-lapse ----
  /** Its history on the way from the server. */
  const lapseCtrl = useRef<AbortController | null>(null);
  const loadLapse = async () => {
    lapseCtrl.current?.abort();
    const ctrl = (lapseCtrl.current = new AbortController());
    const { area, step: asked } = cm.current!.replayView();
    try {
      const { edits, step } = await api.edits(area, asked, ctrl.signal);
      return ctrl.signal.aborted || !cm.current ? null : { edits, loaded: { area, asked, step } };
    } catch (e) {
      if (ctrl.signal.aborted) return null;
      throw e;
    } finally {
      if (lapseCtrl.current === ctrl) lapseCtrl.current = null;
    }
  };
  const startReplay = async () => {
    if (!cm.current || replayLoading) return;
    setReplayLoading(true);
    try {
      const got = await loadLapse();
      if (!got) return;
      if (!got.edits.length) return say(t('Nothing has been drawn here yet.'));
      setPanel(null);
      setFollow(false);
      const plan = planReplay(got.edits);
      cm.current.startReplay(plan, got.loaded.step);
      setReplay({ plan, loaded: got.loaded, pos: 0, playing: true });
    } catch (e) {
      say((e as Error).message, 'error');
    } finally {
      setReplayLoading(false);
    }
  };
  /** Where another plan (in squares of `step`) has got to by the moment one is at. */
  const samePlace = (now: Replay, plan: ReplayPlan, step: number) =>
    now.pos >= now.plan.total ? plan.total : sameMoment({ plan, step }, { plan: now.plan, step: now.loaded.step }, now.plan.countAt(now.pos));
  const stopReplay = () => {
    lapseCtrl.current?.abort();
    cm.current?.endReplay();
    setReplay(null);
  };
  // The map can be moved and zoomed meanwhile: then the time-lapse goes on from the same moment, with
  // what's in view now.
  useEffect(() => {
    if (!replay || !cm.current) return;
    const { area: a, step } = cm.current.replayView();
    const { area: b, asked } = replay.loaded;
    if (step === asked && a.x0 >= b.x0 && a.y0 >= b.y0 && a.x1 <= b.x1 && a.y1 <= b.y1) return lapseCtrl.current?.abort();
    const timer = setTimeout(async () => {
      const got = await loadLapse().catch(() => null); // (The next move tries again.)
      const now = live.current.replay;
      if (!got || !now) return;
      if (now.loss) return playLoss(got, now.loss, now);
      if (!got.edits.length) return;
      const plan = planReplay(got.edits);
      const pos = samePlace(now, plan, got.loaded.step);
      cm.current!.startReplay(plan, got.loaded.step, pos);
      setReplay({ ...now, plan, loaded: got.loaded, pos });
    }, LAPSE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [mapMoves, !!replay]);
  useEffect(() => {
    if (!replay?.playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setReplay((r) => {
        if (!r || !r.playing) return r;
        const pos = Math.min(r.plan.total, r.pos + dt);
        return { ...r, pos, playing: pos < r.plan.total };
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [replay?.playing, replay?.plan]);
  const replayCount = replay ? replay.plan.countAt(replay.pos) : 0;
  useEffect(() => {
    if (replay) cm.current?.showReplay(replay.pos);
  }, [replay?.pos, replay?.plan]);

  // ---- tapping the map: which team holds a pixel (never who drew it) ----
  function handleCellClick(cell: Cell, z: number) {
    const { me, replay } = live.current;
    const m = cm.current;
    if (!m || replay || z < LIVE_MIN_ZOOM) return;
    const p = m.getPixel(cell.x, cell.y);
    if (p) return say(p.team === me?.team ? t('Team {team} (your team)', { team: t(TEAM_NAMES[p.team]) }) : teamText(p.team));
    if (getToken()) say(t('Not drawn yet. Go here while drawing to make it yours.'));
    else say(viewOnly ? t('Not drawn yet. Get the app to draw it by going there.') : t('Not drawn yet. Tap Start drawing and go there to color it.'));
  }

  const goHome = () => {
    askForCompass();
    if (geo.status === 'ok' && cm.current) {
      setFollow(true);
      cm.current.flyTo(geo.lng, geo.lat);
    } else if (geo.status === 'denied' || geo.status === 'unavailable') setPanel({ kind: 'location' });
    else say(hereError || t('Still finding your location…'));
  };

  // ---- dev: simulated location ----
  const updateSim = (v: { lat: number; lng: number } | null) => {
    setSim(v);
    if (v) sessionStorage.setItem(SIM_KEY, JSON.stringify(v));
    else sessionStorage.removeItem(SIM_KEY);
  };
  const simStep = (dx: number, dy: number) => {
    if (!config || !sim) return;
    const c = lngLatToCell(sim.lng, sim.lat, config.gridLevel);
    const [lng, lat] = gridToLngLat(c.x + dx + 0.5, c.y + dy + 0.5, config.gridLevel);
    updateSim({ lat, lng });
    if (!drawing || !follow) cm.current?.follow(lng, lat);
  };
  const simHere = () => {
    const c = cm.current?.center();
    if (c) updateSim(c);
  };

  // ---- status line ----
  let status: { text: string; action?: () => void } | null = null;
  if (token && config && !replay) {
    const help = () => setPanel({ kind: 'location' });
    if (geo.status === 'denied') status = { text: t('Location is off. Tap to turn it on'), action: help };
    else if (geo.status === 'unavailable') status = { text: t('Can’t find your location. Tap for help'), action: help };
    else if (gone && drawing) status = { text: t('No connection. Keep going: your route is saved and drawn in when you’re back online') };
    else if (gone) status = { text: t('Connecting…') };
    else if (tooRough) status = { text: t('Your location is too rough to draw. Tap for help'), action: help };
    else if (geo.status !== 'ok' || rough) status = { text: t('Finding your location…') };
    else if (hereError) status = { text: devEnabled ? `${hereError} Try “Simulate location”.` : hereError };
    else if (drawing && note) status = { text: note };
    else if (drawing && !follow) status = { text: t('Back to you'), action: goHome };
  }
  /** While they draw, someone who hasn't closed a loop yet is told what to do. */
  const hint = hintFor(me?.progress, walk);
  // A rough fix (Wi-Fi on a laptop) is worth knowing about, but not worth a banner.
  const roughFix = geo.status === 'ok' && !geo.simulated && geo.accuracy > 60 ? Math.round(geo.accuracy) : null;
  const pixelMeters = config && geo.status === 'ok' ? Math.round(cellSizeMeters(geo.lat, config.gridLevel)) : null;
  const replayEdit = replay && replayCount > 0 ? replay.plan.edits[replayCount - 1] : replay?.plan.edits[0];

  if (outdated) {
    return (
      <div className="fatal">
        <Logo size={28} />
        <p>{t('This version of Paper.irl is out of date.')}</p>
        <p className="small muted">{t('Update it from the App Store to keep playing. Your account and everything you’ve drawn stay as they are.')}</p>
        {outdated.storeUrl && (
          <a className="primary update-link" href={outdated.storeUrl} target="_blank" rel="noopener">
            {t('Open the App Store')}
          </a>
        )}
      </div>
    );
  }

  if (configError) {
    return (
      <div className="fatal">
        <Logo size={28} />
        <p>{t('Connecting to the Paper.irl server…')}</p>
        <p className="small muted">
          {t('Check that you’re online. Trying again…')}
        </p>
      </div>
    );
  }

  return (
    <div className={`app${drawing ? ' is-drawing' : ''}${tour && !tourChrome ? ' touring' : ''}`} style={me ? teamStyle(me.team) : undefined}>
      <div ref={mapEl} className="map" />
      {noMap && (
        <p className="no-map">
          {isApp ? t('The map can’t be shown right now. Close Paper.irl and open it again.') : t('This browser can’t show the map. Try another one, or a newer version of it.')}
        </p>
      )}
      <div
        className={`map-loading${(pixelsLoading || bordersLoading || replayLoading) && !noMap && !replay && !tour ? ' on' : ''}${boardOpen ? ' over-board' : token ? '' : ' over-card'}`}
        aria-hidden="true"
      />

      <header className="topbar">
        {/* Someone who plays has the teams' scores there; the game's name is for who is new, and the website. */}
        {!token && (
          <div className="brand">
            <Logo />
            <span>Paper.irl</span>
          </div>
        )}
        <div className={`top-actions${token ? ' playing' : ''}`}>
          <button className={`pill-btn board-btn${token ? ' has-standings' : ''}`} onClick={() => (boardOpen ? leaveSheet(() => setPanel(null)) : setPanel({ kind: 'leaderboard' }))} aria-label={t('Leaderboard')}>
            <IconBoard />
            {token ? world && <Standings teams={world.teams} mine={me?.team} /> : <span className="hide-md">{t('Leaderboard')}</span>}
          </button>
          {viewOnly && <LanguageLink className={panel ? ' wide-only' : ''} />}
          {viewOnly && (
            // (On a phone there's one at the bottom, unless a panel covers it: it then takes the language's place.)
            <GetAppButton className={`pill-btn join-btn${panel ? '' : ' wide-only'}`} storeUrl={config?.app.storeUrl} onAsk={() => setGetApp(true)} />
          )}
          {me && (
            <button
              className="pill-btn me-chip"
              onClick={() =>
                panel?.kind === 'profile' && panel.username === me.username ? leaveSheet(() => setPanel(null)) : setPanel({ kind: 'profile', username: me.username })
              }
              aria-label={friends.asking ? t('Your profile: {n} {n|friend request|friend requests}', { n: friends.asking }) : t('Your profile')}
            >
              <span className="me-avatar-wrap">
                <span className={`me-avatar ${me.team}`}>{me.username[0].toUpperCase()}</span>
                <span className="me-level" title={levelLine(me.level)} aria-label={levelLine(me.level)}>{me.level}</span>
              </span>
              {friends.asking > 0 ? (
                <span className="ask-count" aria-hidden>{friends.asking}</span>
              ) : me.account && noLogin(me.account) && (
                <span className="nudge-dot" title={unsaved ? t('Sign in to keep your account') : t('Set a password to play on your other devices')} />
              )}
              <span className="me-name hide-md">{me.username}</span>
              <span className="me-count" title={t('Pixels you hold')}>{num(me.owned)}</span>
            </button>
          )}
        </div>
      </header>

      {status && (
        <button className={`status${status.action ? ' actionable' : ''}`} onClick={status.action} disabled={!status.action}>
          {status.text}
        </button>
      )}

      {celebration && (
        <button
          key={celebration.id}
          className="celebrate"
          role="status"
          onClick={() => {
            setCelebration(null);
            if (me) setPanel({ kind: 'profile', username: me.username });
          }}
        >
          <b>
            {celebration.flame && <Flame lit size={18} />}
            {celebration.title}
          </b>
          <span>{celebration.text}</span>
        </button>
      )}

      {toast && (
        <div key={toast.id} className={`toast ${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}

      <div className="bottom" ref={bottom}>
        <div className="bottom-row">
          <div ref={creditEl} className="credit" />
          {!replay && (
            <>
              {pixelMeters !== null && zoom >= SCALE_MIN_ZOOM && (
                <span className="scale-note" title={roughFix ? t('Your location is approximate. Phones with GPS are more precise.') : undefined}>
                  {t('1 pixel ≈ {m} m', { m: pixelMeters })}
                  {roughFix && ` · ${t('location ±{m} m', { m: roughFix })}`}
                </span>
              )}
              <div className="map-tools">
                {(token || viewOnly) && (
                  <button onClick={startReplay} aria-label={t('Time-lapse')} title={t('Time-lapse of this area')}>
                    <IconReplay />
                  </button>
                )}
                {token && (
                  <button
                    className={refreshing ? 'spinning' : ''}
                    onClick={refreshLocation}
                    aria-label={t('Refresh your location')}
                    title={t('Refresh your location')}
                    aria-busy={refreshing}
                  >
                    <IconRefresh />
                  </button>
                )}
                {token && (
                  <button className={`locate${drawing && follow ? ' following' : ''}`} onClick={goHome} aria-label={t('Go to where you are')} title={t('Go to where you are')}>
                    <IconLocate />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        {replay ? (
          <div className="replay-bar">
            <button
              className="icon-btn ghost"
              aria-label={replay.playing ? t('Pause') : t('Play')}
              onClick={() =>
                setReplay((r) => r && { ...r, playing: !r.playing, pos: !r.playing && r.pos >= r.plan.total ? 0 : r.pos })
              }
            >
              {replay.playing ? <IconPause /> : <IconPlay />}
            </button>
            <div className="replay-track">
              <input
                type="range"
                min={0}
                max={Math.ceil(replay.plan.total)}
                value={Math.round(replay.pos)}
                aria-label={replay.loss ? t('Replay position') : t('Time-lapse position')}
                onChange={(e) => setReplay((r) => r && { ...r, pos: Number(e.target.value), playing: false })}
              />
              {replay.loss ? (
                <div className="replay-loss">{replay.loss.text}</div>
              ) : (
                <div className="replay-meta">
                  <span>{replayEdit ? hourText(replayEdit[3]) : ''}</span>
                  <span>
                    {replay.loaded.step === 1 && t('{n} / {total} edits', { n: replayCount, total: replay.plan.edits.length })}
                  </span>
                </div>
              )}
            </div>
            <button className="icon-btn ghost" aria-label={replay.loss ? t('Close replay') : t('Close time-lapse')} onClick={stopReplay}>
              <IconClose />
            </button>
          </div>
        ) : viewOnly ? (
          <div className="guest-bar view-only">
            <div className="guest-text">
              <b>{t('You’re watching the live map')}</b>
              <span className="muted">
                {t('Four teams are coloring in the real world. Zoom in on a glowing spot to see what’s been drawn, and get the app to draw too.')}
              </span>
              {/* (Its room is kept until the numbers are in, so nothing moves.) */}
              <div style={world ? undefined : { visibility: 'hidden' }}>
                <TeamScore teams={world?.teams ?? { red: 0, blue: 0, green: 0, yellow: 0 }} />
              </div>
            </div>
            <div className="guest-actions">
              <GetAppButton className="primary" storeUrl={config?.app.storeUrl} onAsk={() => setGetApp(true)} />
              <a className="secondary" href={pageLink('/support')}>
                {t('How to play')}
              </a>
            </div>
          </div>
        ) : !token ? (
          <StartCard invitedBy={invitedBy} onStart={begin} onLogin={() => setLoggingIn(true)} />
        ) : keep === 'card' && me?.account && config ? (
          <KeepCard
            me={me}
            token={token}
            pixels={Math.max(me.owned, walk.painted)}
            place={placeLine}
            signIn={config.signIn}
            onSaved={(account) => {
              setMe((m) => m && { ...m, account });
              setKeep('name');
            }}
            onSwitch={goBack}
            onUsername={() => setKeep('login')}
            onLater={() => setKeep(null)}
          />
        ) : atHome ? (
          <AtHomeCard
            onPick={remindLater}
            onGoing={() => {
              setAtHome(false);
              if (!drawing) startDrawing();
            }}
          />
        ) : (
          <>
            {landCard && (
              <div className="keep-open resume" role="status">
                <IconBell />
                <span>
                  {landCard.at === null ? (
                    <b>{landCard.text}.</b>
                  ) : (
                    rich('<b>{what}</b> around here, {time} ago.', {
                      what: landCard.text,
                      time: awayText(Math.max(60, Math.round((Date.now() - landCard.at) / 1000))),
                    })
                  )}
                </span>
                {(landCard.at === null || landCard.replay) && (
                  <button className="resume-btn" disabled={replayLoading} onClick={() => void showLostLand()}>
                    {landCard.replay === 'seen' ? t('Watch again') : t('Show me')}
                  </button>
                )}
                <button className="keep-open-close" onClick={() => setLandCard(null)} aria-label={t('Dismiss')}>
                  <IconClose />
                </button>
              </div>
            )}
            {!drawing && done && (
              <div className="keep-open resume drawn" role="status">
                {done.rows?.length !== 0 && <DrawingThumb rows={done.rows} team={done.team} />}
                <span>
                  <b>{t('You drew {pixels}', { pixels: pixelsText(walk.painted) })}</b>
                  <br />
                  {howFar(walk)}
                  {placeLine && <span className="place-line">{placeLine}</span>}
                </span>
                {canShare && done.rows?.length !== 0 && (
                  <button className="resume-btn" disabled={!done.rows} onClick={() => void shareDrawing()}>
                    <IconShare />
                    {t('Share')}
                  </button>
                )}
                <button className="keep-open-close" onClick={() => setDone(null)} aria-label={t('Dismiss')}>
                  <IconClose />
                </button>
              </div>
            )}
            {!drawing && !done && !landCard && !resumable && offer && canOffer(offer) && (
              <div className="keep-open resume" role="status">
                {offer === 'streak' ? <Flame lit size={22} /> : offer === 'friend' ? <IconFriends /> : <IconBell />}
                <span>
                  {offer === 'land'
                    ? rich('<b>Get a notification</b> when another team takes your land?')
                    : offer === 'stopped'
                      ? rich('<b>Drawing stopped by itself.</b> Get a notification if that happens again?')
                      : offer === 'streak'
                        ? rich('<b>{n} days in a row!</b> Get a reminder in the evening if you haven’t drawn yet?', { n: streak.days })
                        : rich('<b>Play with a friend?</b> Invite one, and you both get {xp} XP.', { xp: FRIEND_XP })}
                </span>
                <button className="resume-btn" disabled={alertsBusy} onClick={() => void (offer === 'friend' ? inviteFriend() : turnOnAlerts(offer))}>
                  {offer === 'friend' ? t('Invite') : t('Turn on')}
                </button>
                <button
                  className="keep-open-close"
                  onClick={() => {
                    if (offer === 'friend') inviteOffer.close();
                    else alerts.decline(offer);
                    setOffer(null);
                  }}
                  aria-label={t('Not now')}
                >
                  <IconClose />
                </button>
              </div>
            )}
            {!drawing && resumable && (
              <div className="keep-open resume" role="status">
                <IconWalk />
                <span>{resumeText(resumable, stoppedFirst)}</span>
                <button className="resume-btn" onClick={() => startDrawing(resumable)}>
                  {t('Resume')}
                </button>
                <button
                  className="keep-open-close"
                  onClick={() => leaveTrip(resumable)}
                  aria-label={t('Dismiss')}
                >
                  <IconClose />
                </button>
              </div>
            )}
            {drawing &&
              (paused ? (
                <div key={paused.id} className="keep-open paused" role="alert">
                  <IconAlert />
                  <span>
                    {rich('<b>Drawing paused</b> for {time} while Paper.irl was in the background. Keep it open to draw your whole route.', {
                      time: awayText(paused.seconds),
                    })}
                  </span>
                  <button className="keep-open-close" onClick={() => setPaused(null)} aria-label={t('Dismiss')}>
                    <IconClose />
                  </button>
                </div>
              ) : tooRough ? null : me && hint ? ( // (Nothing is drawn now: the notice at the top says why.)
                <HintBubble hint={hint} team={me.team} locked={inBackground} onAtHome={canRemind && isNew(me.progress) ? () => setAtHome(true) : undefined} />
              ) : (
                <div className="keep-open" role="note">
                  {inBackground ? <IconWalk /> : <IconAlert />}
                  <span>
                    {inBackground
                      ? rich('<b>Put your phone away</b> if you like: Paper.irl keeps drawing with the screen locked, until you tap Stop.')
                      : rich('<b>Keep Paper.irl open</b> with the screen on. Drawing pauses if you switch apps or lock your phone.')}
                  </span>
                </div>
              ))}
            {drawing ? (
              <div className="draw-bar">
                <div className="draw-info">
                  <span className="draw-team">
                    {me && <TeamChip team={me.team} />}
                    <span>{me ? rich('<b>Drawing</b> · Team {team}', { team: t(TEAM_NAMES[me.team]) }) : t('Loading…')}</span>
                  </span>
                  <span className="draw-stats" aria-live="polite">
                    <span>
                      <b>{num(walk.painted)}</b> <i>{t('Pixels')}</i>
                    </span>
                    <span>
                      <b>{distanceText(walk.meters)}</b> <i>{t('Distance')}</i>
                    </span>
                    <span>
                      <b>{num(walk.loops)}</b> <i>{t('Loops')}</i>
                    </span>
                  </span>
                </div>
                <button
                  className="draw-btn stop"
                  onClick={() => {
                    tap();
                    stopDrawing();
                  }}
                >
                  <IconStop />
                  {t('Stop')}
                </button>
              </div>
            ) : (
              <div className="dock">
                {me && streak.days > 0 && (
                  <button
                    className={`streak-chip${streak.done ? ' on' : ''}`}
                    onClick={() => setPanel({ kind: 'profile', username: me.username })}
                    aria-label={streak.done ? t('{n}-day streak', { n: streak.days }) : t('{n}-day streak. Draw today to keep it going', { n: streak.days })}
                  >
                    <Flame lit={streak.done} size={24} />
                    {streak.days}
                  </button>
                )}
                <button className="draw-btn start" onClick={() => startDrawing()} disabled={!me}>
                  {me && colorBlind ? <TeamChip team={me.team} /> : <IconWalk />}
                  <span>
                    <b>{t('Start drawing')}</b>
                    <i>{me ? teamText(me.team) : t('Loading…')}</i>
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {devEnabled && token && !replay && (
        <DevPanel
          active={!!sim}
          onToggle={(on) => (on ? simHere() : updateSim(null))}
          onHere={simHere}
          onStep={simStep}
          cell={here}
          hint={config?.devLocationAllowed ? 'Testing tool: only in development' : 'Testing tool: only for your account'}
        />
      )}

      {boardOpen && (
        <LeaderboardPanel
          scope={scope}
          onScope={chooseScope}
          period={period}
          onPeriod={setPeriod}
          board={shownBoard}
          state={shownState}
          picked={!!pickedId}
          onBackToMine={() => setPicked(null)}
          onShowOnMap={() => areaScope && void showArea(areaScope, shownBoard?.area)}
          mapNote={
            areaData?.scope === scope && areaData.zoomIn
              ? scope === 'hood'
                ? t('Zoom in to see neighborhood borders.')
                : t('Zoom in to see city borders.')
              : null
          }
          mapStatus={
            scope !== 'hood' || areaData?.scope !== 'hood' || areaData.zoomIn
              ? null
              : areaData.pending
                ? t('Loading the neighborhoods here… The first look at a new place can take a minute or two.')
                : areaData.failed
                  ? t('Some neighborhoods here couldn’t be loaded yet: the free map server is busy. Trying again soon.')
                  : null
          }
          me={me}
          requests={friends.asking}
          onFriends={() => setPanel({ kind: 'friends', from: 'leaderboard' })}
          onClose={() => setPanel(null)}
          onOpenPlayer={(u) => setPanel({ kind: 'profile', username: u })}
        />
      )}
      {panel?.kind === 'location' && (
        <LocationHelp
          status={geo.status === 'unavailable' ? 'unavailable' : geo.status === 'ok' ? 'rough' : 'denied'}
          onRetry={retryLocation}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === 'profile' && (
        <ProfilePanel
          username={panel.username}
          me={me}
          token={token}
          players={world?.players}
          onClose={() => setPanel(null)}
          friends={friends}
          onFriends={() => setPanel({ kind: 'friends', from: 'profile' })}
          today={today}
          onKeep={keepAccount}
          onRename={changeName}
          onTutorial={() => me && startTour(me.team)}
          onSettings={() => setPanel({ kind: 'settings' })}
          onOpenPlayer={(u) => setPanel({ kind: 'profile', username: u })}
          say={say}
        />
      )}
      {panel?.kind === 'friends' && me && token && (
        <FriendsPanel
          me={me}
          token={token}
          config={config}
          friends={friends}
          alerts={alerts}
          version={friendNews}
          onBack={() => setPanel(panel.from === 'leaderboard' ? { kind: 'leaderboard' } : { kind: 'profile', username: me.username })}
          backTo={panel.from === 'leaderboard' ? t('Back to the leaderboard') : t('Back to your profile')}
          onClose={() => setPanel(null)}
          onBoard={() => {
            chooseScope('friends');
            setPanel({ kind: 'leaderboard' });
          }}
          onOpenPlayer={(u) => setPanel({ kind: 'profile', username: u })}
          say={say}
        />
      )}
      {panel?.kind === 'settings' && me && token && (
        <SettingsPanel
          me={me}
          token={token}
          config={config}
          alerts={alerts}
          onBack={() => setPanel({ kind: 'profile', username: me.username })}
          onClose={() => setPanel(null)}
          onAccount={(account) => setMe((m) => m && { ...m, account })}
          onKeep={keepAccount}
          onSignOut={signOut}
          onDeleted={() => {
            signOut();
            say(t('Your account was deleted.'), 'ok');
          }}
        />
      )}

      {meet && token && (
        <MeetTeam
          team={me?.team ?? meet.team}
          friend={meet.friend}
          token={token}
          onFriend={friendJoined}
          onTutorial={() => void leaveMeet(false)}
          onSkip={() => void leaveMeet(true)}
        />
      )}

      {invited && token && (
        <InvitedModal
          friend={invited.friend}
          mine={me?.team ?? meet?.team}
          busy={invited.busy}
          error={invited.error}
          onPick={(apart) => void pickTeam(apart)}
          onClose={() => setInvited(null)}
        />
      )}

      {tour && config && (
        <Tutorial
          team={tour.team}
          first={!!tour.first}
          map={cm.current}
          level={config.gridLevel}
          where={() => {
            const g = live.current.geo;
            return g.status === 'ok' ? { lng: g.lng, lat: g.lat } : null;
          }}
          locating={() => live.current.geo.status === 'locating'}
          onChrome={setTourChrome}
          onFinish={finishTour}
        />
      )}

      {resetLink && (
        <ResetPassword
          link={resetLink}
          onClose={() => setResetLink(null)}
          onDone={(r) => {
            if (token) signOut(); // this device's session ended with the reset, or was someone else's
            setResetLink(null);
            enter(r);
            say(t('Password changed. You’re logged in as {name}.', { name: r.username }), 'ok');
          }}
        />
      )}

      {getApp && config?.app.storeUrl && <GetApp storeUrl={config.app.storeUrl} onClose={() => setGetApp(false)} />}

      {keep && keep !== 'card' && me?.account && token && config && !loggingIn && (
        <KeepForm
          key={keep}
          kind={keep}
          me={me}
          token={token}
          withEmail={config.signIn.email}
          onRename={changeName}
          onAccount={(account) => setMe((m) => m && { ...m, account })}
          onHadOne={() => {
            setKeep('card');
            setLoggingIn(true);
          }}
          onClose={() => setKeep(keep === 'login' ? 'card' : null)}
          onDone={(email) => {
            setKeep(null);
            say(email ? t('We sent a link to {email}. Open it to confirm your email.', { email }) : t('Saved! You can log in on any phone now.'), 'ok');
          }}
        />
      )}

      {loggingIn && config && (!token || unsaved) && !resetLink && (
        <Onboarding
          signIn={config.signIn}
          from={token ?? undefined}
          invitedBy={invitedBy}
          onClose={() => setLoggingIn(false)}
          onDone={(r, created) => {
            if (token) return goBack(r);
            enter(r);
            if (created) setMeet({ team: r.team, friend: inviterOf(r), located: false });
          }}
        />
      )}
    </div>
  );
}
