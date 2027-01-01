import express, { type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { Store, type BoardRow, type LoginProvider, type Painted, type Player, type ReportRow } from './db.js';
import { APP_BUNDLE_ID, type AppleAccess } from './apple.js';
import { IdTokens, SignInError, type FetchKeys, type Identity } from './oauth.js';
import { confirmMail, resetMail, takenMail, type Mailer } from './mail.js';
import { confirmPage, homePage, noInvitePage, nothingHerePage, resetPage, stopNewsPage } from './pages.js';
import { invitePage } from './invite.js';
import { SITE_FILES, viewPage, type Site } from './site.js';
import { qrSvg } from './qr.js';
import { everyStore } from '../shared/links.js';
import { privacyPage } from './privacy.js';
import { supportPage } from './support.js';
import { termsPage } from './terms.js';
import { TileRenderer } from './tiles.js';
import { madeUpName, nameProblem } from './names.js';
import { pageWords, wordsFor, WORDS, type PlainKey, type Words } from './lang.js';
import { FriendAlerts, JoinAlerts, LandAlerts, StreakAlerts, type AlertTimings, type LoopCells } from './alerts.js';
import type { News } from './news.js';
import { NewsMail, STOP_PATH, type NewsTimings } from './newsMail.js';
import { OPENED, OwnerMail, type Owner, type OwnerMailTimings } from './ownerMail.js';
import { dayBySun, isZone, knownZone, periodStart, timeIn } from './zones.js';
import { ALERT_KINDS, OWNER_ALERTS, type LandAlert } from '../shared/alerts.js';
import { isLang, type Lang } from '../shared/i18n.js';
import type { Pusher } from './push.js';
import { checkPassword, hashPassword, hashToken, ipKey, newToken, PASSWORD_MIN, Throttle, validPassword, verifyPassword } from './auth.js';
import { existsSync, readFileSync } from 'node:fs';
import { hoodOutline, Neighbourhoods, pointInRings, TILE_LEVEL as HOOD_TILE_LEVEL, type Hood, type HoodProvider } from './neighbourhoods.js';
import { Places, PLACE_TILE_LEVEL, type PlaceProvider, type ShapeProvider } from './places.js';
import {
  CHUNK_SIZE,
  cellSizeMeters,
  chunkKey,
  chunkOf,
  gridToLngLat,
  haversine,
  lineCells,
  lngLatToCell,
  type Cell,
  type Span,
} from '../shared/grid.js';
import { contactCode, isContactCode, MAX_CONTACTS } from '../shared/contacts.js';
import { DrawingShape } from '../shared/drawing.js';
import {
  BOARD_SCOPES,
  LATE_FIX_MAX_MS,
  PERIODS,
  PERIOD_MS,
  TEAM_CODE,
  TRIP_UPLOAD_MAX,
  TRIP_UPLOAD_PATH,
  noTeams,
  type AreaMap,
  type AreaScope,
  type AuthResult,
  type ChunkRuns,
  type BoardScope,
  type Drawing,
  type DrawStatus,
  type DrawnStep,
  type FillEvent,
  type FriendAsked,
  type Friend,
  type FriendNews,
  type History,
  type Friends,
  type FriendsChange,
  type FromContacts,
  type Invites,
  type Leaderboard,
  type LocationPayload,
  type LocationStatus,
  type Account,
  type OtherAccount,
  type Period,
  type PlayerStats,
  type ReportedPlayer,
  type ReportReason,
  type ServerConfig,
  type SignInReply,
  type Team,
  type TripLoops,
  type TripUploadReply,
} from '../shared/protocol.js';
import { runsOf, spansOf } from '../shared/runs.js';
import { streakOn } from '../shared/streak.js';
import { lookBefore } from './before.js';
import { TimeLapses, toHours } from './lapse.js';
import { holesAlong, holesAt, inSpans, spanIndex, type SpanIndex } from './enclose.js';

export interface AppOptions {
  port: number;
  dbPath: string;
  gridLevel: number;
  /** Strictest accepted location precision (metres), for ordinary players. */
  maxAccuracyMeters: number;
  /** Looser precision for players who have the testing tools (it also applies to drawing). */
  relaxedAccuracyMeters: number;
  /** Faster apparent movement than this (m/s) is treated as a jump and the location refused. */
  maxSpeedMps: number;
  /** Location fixes less precise than this (metres) draw nothing (default 40). */
  drawAccuracyMeters?: number;
  /** Everyone gets testing tools (simulated location, relaxed accuracy): development only. */
  devLocationAllowed: boolean;
  /**
   * Usernames that may set their location by hand from anywhere (no looser accuracy). Not given:
   * the owner's account (see OWNER).
   */
  locationTesters?: string[];
  /**
   * Usernames that look after the game: they see players' reports, and can rename and remove
   * players. Not given: the owner's account (see OWNER).
   */
  admins?: string[];
  nearbyRadius: number;
  /** Where neighbourhood boundaries come from; null disables lookups (radius fallback only). */
  hoodProvider: HoodProvider | null;
  /** How long a local leaderboard waits for a first neighbourhood lookup (default 12 s). */
  hoodWaitMs?: number;
  /** Where city and country names come from; null turns city and country boards off. */
  placeProvider?: PlaceProvider | null;
  /** Where city outlines come from (for drawing city borders); null: none. */
  shapeProvider?: ShapeProvider | null;
  /** How long a city or country leaderboard waits for a first lookup (default 8 s). */
  placeWaitMs?: number;
  /** How long a leaderboard is reused before it is counted again (default 10 s). */
  boardCacheMs?: number;
  /**
   * Look up neighbourhood borders ahead of time wherever players have been or drawn, and next to
   * those: a first round soon after start, then one every `everyMs` (off when not given).
   */
  prepareBorders?: { everyMs: number; firstAfterMs?: number; pauseMs?: number };
  /**
   * The built game, for web browsers: to play, or with `viewOnly` just the live map to look at (see
   * site.ts). Without it, the address says that Paper.irl is an iPhone app (pages.ts).
   */
  staticDir?: string;
  viewOnly?: boolean;
  /** The clock location fixes are timed by (tests move it on). */
  now?: () => number;
  /**
   * When hosted behind a provider's proxy, the request header that carries the visitor's real IP
   * (set by that proxy, overwriting anything the visitor sent), e.g. x-real-ip on Railway.
   * Without it, every visitor would look like the proxy, and share one sign-up/log-in limit.
   */
  clientIpHeader?: string;
  /** Sends email (confirming addresses, password resets); null or missing: email is off. */
  mailer?: Mailer | null;
  /** The site's address for links in emails (development: the address a request came to). */
  publicUrl?: string;
  /** Sign in with Google / Apple on the website: this game's client ids (missing: off). */
  googleClientId?: string;
  appleClientId?: string;
  /**
   * The same in the iPhone app: its own Google client id, and what disconnects players from Apple
   * when they delete their account (Apple asks for that of apps with Sign in with Apple).
   */
  googleIosClientId?: string;
  appleAccess?: AppleAccess | null;
  /** Sends alerts to players' iPhones when their land is taken (see alerts.ts); null or missing: off. */
  push?: Pusher | null;
  /** When those alerts are sent (tests are less patient). */
  alertTimings?: Partial<AlertTimings>;
  /**
   * Email whoever looks after the game a summary every week, and when a player is reported (see
   * ownerMail.ts): to their account's confirmed email, or without one to `contactEmail`.
   */
  ownerEmails?: boolean;
  /** When those are sent (tests are less patient). */
  ownerMailTimings?: Partial<OwnerMailTimings>;
  /** News to email all players (see news.ts): needs a `mailer` and `publicUrl`. */
  news?: readonly News[];
  /** How fast that goes out (tests are less patient). */
  newsTimings?: Partial<NewsTimings>;
  /** Shown on the privacy policy, for questions about your data and deleting accounts. */
  contactEmail?: string;
  /** The oldest iPhone app version that still works with this server: older ones ask to be updated. */
  minAppVersion?: string;
  /** The iPhone app's App Store page, for the button on that request. */
  appStoreUrl?: string;
  /** The app's Apple Developer team: iPhones with the app then open invitations (/join/) in it. */
  appleTeamId?: string;
  /** Where Google's and Apple's public keys for checking sign-ins come from (tests give their own). */
  fetchSignInKeys?: FetchKeys;
}

/** Server-side knowledge of where a connected player is. Never sent to other players. */
interface PlayerLocation {
  lat: number;
  lng: number;
  cell: Cell;
  at: number;
  simulated: boolean;
}

const USERNAME_RE = /^[A-Za-z0-9_\-.]{3,20}$/;
/** A plausible email address (trimmed), or null. */
const emailAddress = (v: string) => {
  const e = v.trim();
  return e.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(e) ? e : null;
};

const isLoopback = (addr?: string) => addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
type Headers = Record<string, string | string[] | undefined>;
/** Headers that mean a request was relayed by a proxy or tunnel (e.g. Cloudflare) rather than made directly. */
const PROXY_HEADERS = ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'forwarded', 'x-real-ip'];
const isProxied = (headers: Headers) => PROXY_HEADERS.some((h) => headers[h] !== undefined);

/** The visitor's IP. Behind a proxy or tunnel on the same computer every request comes from localhost. */
export function clientIp(addr: string | undefined, headers: Headers, trustedHeader?: string): string {
  if (trustedHeader) {
    const v = headers[trustedHeader];
    // A list is "client, proxy, …" with the hosting proxy's own entry last: take that one.
    const ip = (Array.isArray(v) ? v.at(-1) : v)?.split(',').at(-1)?.trim();
    if (ip) return ip;
  }
  if (isLoopback(addr)) {
    const cf = headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf) return cf;
    const xff = headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff) return xff.split(',')[0].trim();
  }
  return addr ?? 'unknown';
}

/** The Host header names this computer (a tunnel or a rebinding web page would name another site). */
const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** True for a browser on the computer running the server (not through a tunnel or proxy). */
export const isDirectLocal = (addr: string | undefined, headers: Headers) =>
  isLoopback(addr) && !isProxied(headers) && typeof headers.host === 'string' && LOCAL_HOST_RE.test(headers.host);
const EDIT_REPLAY_LIMIT = 50_000;
const MAX_REPLAY_CELLS = 4096;
/** A time-lapse is at most this many squares a side. (Room for the whole globe, in squares of a screen pixel or two.) */
const MAX_REPLAY_SQUARES = 2048;
/** Most blocks sent for one heat-map view (the busiest ones). */
const HEAT_LIMIT = 20_000;
/** Where the app asks who in someone's contacts plays. */
const CONTACTS_PATH = '/api/friends/contacts';
/** A player can change their username this many times a day (in any 24 hours). */
const NAME_CHANGES = 2;
/** The names a player had before are remembered: this many of them, the latest. */
const FORMER_NAMES_KEPT = 10;
/** Players listed on a leaderboard. */
const BOARD_TOP = 50;
/** The world's board goes to every open app as it changes: at most this often (it's about 5 kB). */
const BOARD_PUSH_MS = 2000;
/** How often pixels drawn before their area was known get their city and country filled in. */
const BACKFILL_EVERY_MS = 120_000;
/** Largest map views (degrees across) that show neighbourhood or city borders. */
const HOOD_VIEW_MAX = 0.8;
const CITY_VIEW_MAX = 8;
/** Views up to this size (degrees) also look up a few points, so nearby cities get borders. */
const CITY_SAMPLE_MAX = 1.5;

// ---- drawing ----
/**
 * Two fixes further apart than this in time or distance are not joined by a line: a new stretch
 * starts (any speed draws, so a car's fixes a few seconds apart still join up).
 */
const DRAW_GAP_MS = 120_000;
const DRAW_GAP_M = 1_000;
/**
 * A trip being drawn, kept across connections (see `trips`): its last point (whichever device sent it:
 * a page's connection, or the iPhone app while the phone is locked), when it last drew, and the shape
 * of what it drew.
 */
interface KeptTrip {
  trip: number;
  last: PlayerLocation | null;
  at: number;
  shape: DrawingShape;
  /** How far it went, in all the steps the shape has. */
  meters: number;
  /** The loops it closed, as the player's map was told (at most LOOPS_KEPT numbers in all: the last ones). */
  loops: FillEvent[];
  /** The id of the last of them that is saved (0: none). */
  saved: number;
}
const LOOPS_KEPT = 60_000;
/** The shape of a trip that is over is kept for this long, for its picture; at most this many of them. */
const FINISHED_KEPT_MS = 60 * 60_000;
const FINISHED_KEPT = 2000;
/** Loops with up to this many pixels inside are filled in at once; bigger ones in the background. */
const FILL_NOW = 20_000;
/** Pixels filled per turn in the background (a few hundredths of a second, so the game stays quick). */
const FILL_BATCH = 16_000;
/**
 * Each move looks whether ground beside it is surrounded already, following its edge up to this many steps
 * (a millisecond or two: enough for land of 30 × 30 km, or a trail of 60 km)…
 */
const LOOK_STEPS = 10_000;
/** …and however long the edge is when a player starts drawing, and this often from then on. */
const LOOK_FAR_MS = 60_000;

/** What closing loops on one move added up to. */
interface Loops {
  /** Pixels inside small loops, filled in at once. */
  inside: Cell[];
  /** What big loops surround, to fill in the background (with their fill's id). */
  later: { spans: Span[]; id: number }[];
  /** Loops that surrounded something. */
  count: number;
  /** Each loop's fill, for the map to show it flooding in. */
  shapes: FillShape[];
}

/** A loop's fill as the map is told about it ('fill' event). */
interface FillShape {
  id: number;
  spans: Span[];
  /** The cell that closed it. */
  at: Cell;
  count: number;
  big: boolean;
  /** What was drawn there before (for the player who closed it). */
  before: FillEvent['before'];
}

/** Fill events carry at most this many rows (huge loops send every few rows). */
const FILL_EVENT_ROWS = 4096;

/** A big loop being filled in the background, a batch at a time. */
interface FillJob {
  playerId: number;
  team: Team;
  spans: Span[];
  /** Where it has got to: the span, and the next x along it. */
  span: number;
  x: number;
  filled: number;
  lastUpdate: number;
  /** When the loop was closed (its time in the history). */
  closedAt: number;
  /** Its cells, for looking up: they count as the team's while waiting (more loops can close on them). */
  rows: SpanIndex;
  /** Its 'fill' event's id ('fillDone' follows when it is done). */
  id: number;
}

/** Country names by ISO code, from the country borders that ship with the game. */
const COUNTRY_NAMES = new Map<string, string>(
  (JSON.parse(readFileSync(new URL('../shared/countries.json', import.meta.url), 'utf8')) as GeoJSON.FeatureCollection).features.map(
    (f) => [f.properties!.id as string, f.properties!.name as string],
  ),
);

/**
 * The game's owner: their account, made before this date (so whoever takes the name on another
 * server isn't). With no LOCATION_TESTERS they may set their location by hand, and with no ADMINS
 * they look after the game (reports, renaming and removing players).
 */
export const OWNER = { username: 'wbk2011', madeBefore: Date.UTC(2026, 11, 16) };

/** Where the app's pages run: the iPhone app (Capacitor), and an Android one should there be one. */
export const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost']);

export function createApp(opts: AppOptions) {
  const L = opts.gridLevel;
  const store = new Store(opts.dbPath, L);
  const hoods = new Neighbourhoods(store, opts.hoodProvider, opts.hoodWaitMs);
  const places = new Places(store, opts.placeProvider ?? null, L, opts.placeWaitMs, opts.shapeProvider ?? null);
  const drawAccuracy = opts.drawAccuracyMeters ?? 40;
  const clock = opts.now ?? Date.now;
  /**
   * The trip each player is drawing (by player id), kept across connections for as long as fixes
   * can come late: a phone coming back from the background (the iPhone app records the walk
   * meanwhile) or out of a dead zone reconnects, and its line goes on from the last point (see 'draw').
   * How far it got is also saved as it goes (see saveTrips), for when the server restarts on the way.
   */
  const trips = new Map<number, KeptTrip>();
  /** Each player's last trip, once it is over (the latest last): see GET /api/drawing. */
  const finished = new Map<number, KeptTrip>();
  /**
   * Saves the trips that drew something since the last time: their shape and the loops, but not the
   * player's last point. (Once for all the fixes of an upload.)
   */
  const unsaved = new Set<number>();
  /** (If that fails, the game goes on: the trip is still in memory.) */
  const orSaySo = (save: () => void) => {
    try {
      save();
    } catch (e) {
      console.error(`[trip] not saved: ${(e as Error)?.stack ?? e}`);
    }
  };
  const saveTrip = (playerId: number, over: boolean, t: KeptTrip) =>
    orSaySo(() => {
      store.saveTrip(playerId, over, { ...t, shape: t.shape.save() });
      const more = t.loops.filter((l) => l.id > t.saved);
      if (!more.length) return;
      store.saveLoops(playerId, t.trip, more, t.loops[0].id);
      t.saved = more[more.length - 1].id;
    });
  let saveTimer: NodeJS.Immediate | null = null;
  const saveTrips = () => {
    if (saveTimer) clearImmediate(saveTimer);
    saveTimer = null;
    for (const id of unsaved) {
      const t = trips.get(id);
      if (t && !t.shape.empty) saveTrip(id, false, t);
    }
    unsaved.clear();
  };
  const saveSoon = (playerId: number) => {
    unsaved.add(playerId);
    saveTimer ??= setImmediate(saveTrips);
  };
  /**
   * A player's trips, from what was saved if the server has restarted since. (Looked up when they are
   * asked for, not on starting: the server before this one may still have been drawing then.)
   */
  const recall = (playerId: number) => {
    if (trips.has(playerId) || finished.has(playerId)) return;
    const now = clock();
    for (const { over, trip, at, meters, shape: data } of store.savedTrips(playerId)) {
      const shape = now - at <= (over ? FINISHED_KEPT_MS : LATE_FIX_MAX_MS) && DrawingShape.saved(data);
      if (!shape) continue;
      const loops = store.savedLoops(playerId, trip);
      (over ? finished : trips).set(playerId, { trip, last: null, at, shape, meters, loops, saved: loops[loops.length - 1]?.id ?? 0 });
    }
  };
  /** A player's trip by the app's id for it: the one they are drawing, or their last one. */
  const tripNamed = (playerId: number, trip: number) => {
    recall(playerId);
    return [trips.get(playerId), finished.get(playerId)].find((t) => t?.trip === trip);
  };
  const finish = (playerId: number, trip: KeptTrip) => {
    if (unsaved.has(playerId)) saveTrips();
    trips.delete(playerId);
    trip.at = clock();
    orSaySo(() => store.endTrip(playerId, trip.at));
    finished.delete(playerId);
    finished.set(playerId, trip);
    if (finished.size > FINISHED_KEPT) finished.delete(finished.keys().next().value!);
  };
  /** Forgets the trips that can't go on any more, and the drawings that were over a while ago. */
  const forgetTrips = () => {
    const now = clock();
    for (const [id, t] of trips) if (now - t.at > LATE_FIX_MAX_MS) trips.delete(id);
    for (const [id, ph] of phones) if (now - ph.at > LATE_FIX_MAX_MS) phones.delete(id);
    for (const [id, t] of finished) if (now - t.at > FINISHED_KEPT_MS) finished.delete(id);
    orSaySo(() => store.dropOldTrips(now - LATE_FIX_MAX_MS, now - FINISHED_KEPT_MS));
  };
  const forgetTimer = setInterval(forgetTrips, 60_000).unref();

  // ---- achievements and levels (see shared/levels.ts), and streaks (shared/streak.ts) ----
  /** Counts a stretch of drawing toward the player's achievements, and `day` toward their streak. */
  const recordDrawing = (playerId: number, team: Team, painted: Painted[], meters: number, loops: number, day?: number) => {
    const captured = painted.filter((p) => p.prevTeam !== null && p.prevTeam !== team).length;
    const invite = store.recordProgress(playerId, { painted: painted.length, distance: Math.round(meters), captured, loops }, day);
    if (invite) inviteCounted(playerId, invite.inviter);
  };
  /**
   * Each player's time zone, as their app says when it connects: their days are by the calendar there.
   * (Not saved. Without one, from an older app or after a restart, the days go by the sun.)
   */
  const zones = new Map<number, string>();
  /** The day it is for a player who drew at this place and time. */
  const dayFor = (playerId: number, { lng, at }: PlayerLocation) => {
    const zone = zones.get(playerId);
    return zone ? timeIn(zone, at).day : dayBySun(lng, at);
  };
  /** A player's streak as others see it: it's over once a whole day went by without drawing, where they are. */
  const streakDays = (playerId: number) => {
    const zone = zones.get(playerId);
    // (Without their zone: once it went by everywhere. West of the date line, a day ends 12 hours after London's.)
    const today = zone ? timeIn(zone, clock()).day : Math.floor(clock() / 86_400_000 - 0.5);
    return streakOn(store.streak(playerId), today).days;
  };
  const push = opts.push ?? null;
  const landAlerts = push && new LandAlerts(store, push, opts.alertTimings, clock);
  const streakAlerts = push && new StreakAlerts(store, push, opts.alertTimings, clock);
  const friendAlerts = push && new FriendAlerts(store, push, opts.alertTimings, clock);
  const joinAlerts = push && new JoinAlerts(store, push, () => caretakers(), opts.alertTimings, clock);
  const alertsFailed = (e: unknown) => console.error(`[alerts] ${(e as Error)?.stack ?? e}`);
  /** Sends the alerts that are due. */
  const sendAlerts = async () => {
    await Promise.all([landAlerts, streakAlerts, friendAlerts, joinAlerts].map((alerts) => alerts?.tick().catch(alertsFailed)));
  };
  const alertTimer = push && setInterval(() => void sendAlerts(), 30_000).unref();

  // ---------- friends' invitations ----------
  /**
   * The friend who invited a player, from the username they typed in (none is fine): `inviter`, or
   * if there's nobody by that name, what to tell them (`t`: in their language).
   */
  const inviterNamed = (typed: unknown, t: Words): { inviter?: Player; problem?: string } => {
    const name = String(typed ?? '').trim().replace(/^@/, '');
    if (!name) return {};
    // (Also by a name they had before, if nobody else has it: the invitation may be from then.)
    const inviter = USERNAME_RE.test(name) ? store.playerByAnyName(name)?.player : undefined;
    return inviter ? { inviter } : { problem: t('There’s no player called {name}. Check the spelling.', { name: name.slice(0, 20) }) };
  };
  const tellFriend = (playerId: number, news: FriendNews) => io.to(`p:${playerId}`).emit('friend', news);
  /** Tells a friend that someone has joined by their invitation, on their team or another one. */
  const tellJoined = (inviter: Player, { username, team }: Friend) =>
    tellFriend(inviter.id, team === inviter.team ? { username, counted: false } : { username: null, counted: false, apart: { username, team } });
  /** Someone made an account: they are on the leaderboard (at 0), and whoever invited them and the game's owner hear of it. */
  const hasJoined = (p: Player, inviter?: Player) => {
    scheduleLeaderboard();
    if (inviter) tellJoined(inviter, p);
    void joinAlerts?.tick().catch(alertsFailed);
  };
  /** Someone who was invited has now drawn enough: they and their friend both have the XP for it. */
  const inviteCounted = (playerId: number, inviterId: number | null) => {
    const inviter = inviterId === null ? undefined : store.playerById(inviterId);
    tellFriend(playerId, { username: inviter?.username ?? null, counted: true });
    if (!inviter) return;
    tellFriend(inviter.id, { username: store.playerById(playerId)!.username, counted: true });
    io.to(`p:${inviter.id}`).emit('me', ownStats(inviter.id));
  };
  /** An invited player picks the team: the friend's, or (`apart`) another one. (Versions before 1.6 don't ask: the friend's.) */
  const playsApart = (req: Request) => req.body?.apart === true;
  const invitedAs = (inviter?: Player) => inviter && { friend: inviter.username, friendTeam: inviter.team };
  /** Before drawing anything, a player can still say who invited them, and join that friend's team (or another one). */
  const canJoinFriend = (id: number) => !store.inviteOf(id) && !store.progress(id).painted;
  /** Why a player can't say that this friend invited them, if they can't. */
  const cannotJoin = (player: Player, inviter: Player, t: Words): { status: number; error: string } | null =>
    inviter.id === player.id
      ? { status: 400, error: t('That’s your own username.') }
      : !canJoinFriend(player.id)
        ? { status: 409, error: t('You can only join a friend’s team before you’ve drawn anything.') }
        : store.inviteOf(inviter.id)?.inviter === player.id
          ? { status: 400, error: t('{name} joined by your invitation already.', { name: inviter.username }) }
          : null;
  const invitesOf = (id: number): Invites => {
    const by = store.inviteOf(id);
    const inviter = by && by.inviter !== null ? store.playerById(by.inviter) : undefined;
    return {
      team: store.playerById(id)!.team,
      by: by && { username: inviter?.username ?? null, team: inviter?.team ?? null, counted: by.counted },
      friends: store.invitedBy(id),
      canJoin: canJoinFriend(id),
    };
  };

  // ---------- friends ----------
  const friendsOf = (id: number): Friends => {
    const ids = store.friendsOf(id);
    const rows = new Map(store.playersWithPixels([...ids.friends, ...ids.asking, ...ids.asked]).map((r) => [r.id, r]));
    const list = (some: number[]) => store.listed(some.flatMap((i) => rows.get(i) ?? []));
    const friends = list(ids.friends).sort((a, b) => b.value - a.value || a.username.localeCompare(b.username));
    return { friends, asking: list(ids.asking), asked: list(ids.asked), contacts: store.isFindable(id) };
  };
  /** Tells a player's open apps that something about their friends has changed. */
  const tellFriends = (playerId: number, change: FriendsChange = { username: null }) => io.to(`p:${playerId}`).emit('friends', change);

  type Someone = { id: number; username: string } | null | undefined;
  const nameSet = (names?: string[]) => names && new Set(names.map((u) => u.trim().toLowerCase()).filter(Boolean));
  const testers = nameSet(opts.locationTesters);
  const admins = nameSet(opts.admins);
  /**
   * These names give their players rights, which stay with the account when its username is changed:
   * so these are the ones nobody else can have then (see nameRefused).
   */
  const namesWithRights = new Set([OWNER.username, ...(testers ?? []), ...(admins ?? [])]);
  /** Whether a player is who goes by one of these names: has it now, or had it last if nobody does. */
  const goesBy = (p: { id: number }, names: Set<string>) =>
    [...names].some((name) => store.playerByAnyName(name)?.player.id === p.id);
  const isOwner = (p: Someone) => !!p && goesBy(p, new Set([OWNER.username])) && store.createdAt(p.id) < OWNER.madeBefore;
  /** May set their location by hand: a named tester, or with no list, the owner. */
  const isTester = (p: Someone) => !!p && (testers ? goesBy(p, testers) : isOwner(p));
  /** Looks after the game: a named admin, or with no list, the owner. */
  const isAdmin = (p: Someone) => !!p && (admins ? goesBy(p, admins) : isOwner(p));
  const caretakers = () => {
    const named = [...(admins ?? [OWNER.username])].map((name) => store.playerByAnyName(name)?.player);
    return [...new Map(named.filter((p): p is Player => isAdmin(p)).map((p) => [p.id, p])).values()];
  };
  const caretakerEmails = () => caretakers().flatMap((p) => store.emailOf(p.id) ?? []);
  /** Where emails about the game go: to whoever looks after it, or else its address for questions. */
  const ownerAddress = (): Owner => {
    const to = caretakerEmails();
    const phones = caretakers().flatMap((p) => ALERT_KINDS.flatMap((kind) => store.pushDevices(p.id, kind)));
    return { to: to.length ? to : opts.contactEmail ? [opts.contactEmail] : [], zone: phones[0]?.zone, site: opts.publicUrl };
  };
  const ownerMail = opts.ownerEmails && opts.mailer ? new OwnerMail(store, opts.mailer, ownerAddress, opts.ownerMailTimings, clock) : null;
  /** Sends the emails about the game that are due. */
  const sendOwnerMail = async () =>
    ownerMail?.tick().catch((e: unknown) => console.error(`[mail] ${(e as Error)?.stack ?? e}`));
  const ownerMailTimer = ownerMail && setInterval(() => void sendOwnerMail(), 30_000).unref();
  const newsMail = opts.news && opts.mailer && opts.publicUrl ? new NewsMail(store, opts.mailer, opts.news, opts.publicUrl, caretakers, opts.newsTimings, clock) : null;
  /** Emails all players the news that is due. */
  const sendNews = async () => newsMail?.tick().catch((e: unknown) => console.error(`[news] ${(e as Error)?.stack ?? e}`));
  const newsTimer = newsMail && setInterval(() => void sendNews(), 30_000).unref();
  /** A player's own stats: with their progress toward achievements. */
  const ownStats = (id: number): PlayerStats => {
    const stats = store.statsById(id);
    const who = { id, username: stats.username };
    return {
      ...stats,
      progress: store.progress(id),
      streak: store.streak(id),
      ...(isTester(who) && { canSetLocation: true as const }),
      ...(isAdmin(who) && { isAdmin: true as const }),
    };
  };

  const backfill = () => {
    try {
      places.backfill();
      void places.backfillShapes();
    } catch (e) {
      console.error('[places] backfill failed', e);
    }
  };
  const backfillTimers = opts.placeProvider
    ? [setTimeout(backfill, 2000).unref(), setInterval(backfill, BACKFILL_EVERY_MS).unref()]
    : [];
  // Once a day, the counts of pixels drawn over 400 days ago are merged (no time frame goes so far back).
  const compact = () => {
    try {
      store.compactCounts();
    } catch (e) {
      console.error('[store] merging old counts failed', e);
    }
  };
  const compactTimers = [setTimeout(compact, 60_000).unref(), setInterval(compact, 24 * 3600_000).unref()];
  // ---- neighbourhood borders, looked up ahead of time ----
  // Wherever players have been located or have drawn (busiest first), then the areas around
  // those, so the Local tab and its borders are ready before anyone opens them there.
  let preparing: Promise<number> | null = null;
  let closing = false;
  const prepareBorders = (): Promise<number> => {
    if (preparing) return preparing;
    const active = store.activeTiles(HOOD_TILE_LEVEL, L, PLACE_TILE_LEVEL);
    const seen = new Set(active.map((t) => `${t.x}:${t.y}`));
    const around: { x: number; y: number }[] = [];
    const last = 2 ** HOOD_TILE_LEVEL - 1;
    for (const t of active) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = t.x + dx;
          const y = t.y + dy;
          if (x < 0 || y < 0 || x > last || y > last || seen.has(`${x}:${y}`)) continue;
          seen.add(`${x}:${y}`);
          around.push({ x, y });
        }
      }
    }
    const todo = [...active, ...around].slice(0, 600);
    const started = Date.now();
    preparing = hoods
      .prepare(todo, { pauseMs: opts.prepareBorders?.pauseMs, stopped: () => closing })
      .then((made) => {
        if (made) {
          const min = ((Date.now() - started) / 60_000).toFixed(1);
          console.log(`[neighbourhoods] prepared ${made} area lookup${made === 1 ? '' : 's'} ahead of time (${min} min, ${todo.length} areas checked)`);
        }
        return made;
      })
      .catch((e) => {
        console.error('[neighbourhoods] preparing borders failed', e);
        return 0;
      })
      .finally(() => (preparing = null));
    return preparing;
  };
  const prepareTimers =
    opts.prepareBorders && opts.hoodProvider
      ? [
          setTimeout(() => void prepareBorders(), opts.prepareBorders.firstAfterMs ?? 30_000).unref(),
          setInterval(() => void prepareBorders(), opts.prepareBorders.everyMs).unref(),
        ]
      : [];

  const tiles = new TileRenderer(store, L);
  const app = express();
  // The iPhone app runs these same pages from its own origin (see APP_ORIGINS) and calls this
  // server from there, which browsers allow only when the server says so. (Log-ins are tokens the
  // pages send themselves, never cookies, so this lets no other site act as a player.)
  app.use((req, res, next) => {
    res.vary('Origin');
    const origin = req.headers.origin;
    if (origin && APP_ORIGINS.has(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'authorization, content-type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Expose-Headers': 'Retry-After',
        'Access-Control-Max-Age': '3600',
      });
      if (req.method === 'OPTIONS') return void res.status(204).end();
    }
    next();
  });
  // (The iPhone app's trip uploads are bigger, and so are the codes of someone's contacts.)
  const smallJson = express.json({ limit: '16kb' });
  app.use((req, res, next) => ([TRIP_UPLOAD_PATH, CONTACTS_PATH].includes(req.path) ? next() : smallJson(req, res, next)));
  const http = createServer(app);
  const io = new Server(http, { cors: { origin: true } });

  const appleAccess = opts.appleAccess ?? null;
  const publicConfig: ServerConfig = {
    gridLevel: L,
    chunkSize: CHUNK_SIZE,
    overviewMaxZoom: L - 8,
    devLocationAllowed: false,
    maxAccuracyMeters: opts.maxAccuracyMeters,
    nearbyRadius: opts.nearbyRadius,
    site: opts.publicUrl ?? null,
    signIn: {
      email: !!opts.mailer && (!!opts.publicUrl || opts.devLocationAllowed),
      google: opts.googleClientId ?? null,
      apple: opts.appleClientId ?? null,
    },
    app: {
      minVersion: opts.minAppVersion ?? null,
      storeUrl: opts.appStoreUrl ?? null,
      google: opts.googleIosClientId ?? null,
      apple: appleAccess ? APP_BUNDLE_ID : null,
      alerts: false,
    },
  };
  const n = 2 ** L;
  const maxChunk = n / CHUNK_SIZE;
  const isCellInt = (v: number) => Number.isInteger(v) && v >= 0 && v < n;

  /** What the app is told, in the language it asks for. */
  const say = (req: Request) => wordsFor(req.query.lang);
  /** Answers someone who isn't logged in (any more). */
  const unknown = (res: Response) => res.status(401).json({ error: say(res.req)('Unknown player') });

  const tokenOf = (req: Request) => String(req.headers.authorization ?? '').replace(/^Bearer /, '');
  const playerOf = (req: Request) => store.playerByToken(tokenOf(req));
  const authResult = (p: Player, token: string): AuthResult => ({ token, username: p.username, team: p.team });

  // Slow down password guessing and mass sign-ups (account security only — drawing has no limits).
  const loginByName = new Throttle(10, 15 * 60_000);
  const loginByIp = new Throttle(50, 15 * 60_000);
  const signupByIp = new Throttle(20, 60 * 60_000);
  const passwordByPlayer = new Throttle(10, 15 * 60_000);
  /** Who is asking, for these limits: their IP (an IPv6 address by its /64 network). */
  const visitor = (req: Request) => ipKey(clientIp(req.socket.remoteAddress, req.headers, opts.clientIpHeader));
  const tooMany = (res: Response, ms: number) =>
    res.status(429).json({ error: say(res.req)('Too many attempts. Try again in {n} min.', { n: Math.max(1, Math.ceil(ms / 60_000)) }) });
  // Emails: at most a few an hour to any one account, and from any one address.
  const mailByPlayer = new Throttle(5, 60 * 60_000);
  const mailByIp = new Throttle(20, 60 * 60_000);
  const mailTo = new Throttle(3, 60 * 60_000);
  const mailer = opts.mailer ?? null;
  const emailOn = publicConfig.signIn.email;
  /** Where links in emails lead: the site's address (in development, the address the request came to). */
  const siteUrl = (req: Request) =>
    opts.publicUrl ?? (opts.devLocationAllowed ? String(req.headers.origin ?? `${req.protocol}://${req.headers.host}`) : null);
  const idTokens = new IdTokens(
    {
      google: [opts.googleClientId, opts.googleIosClientId],
      apple: [opts.appleClientId, appleAccess && APP_BUNDLE_ID],
    },
    opts.fetchSignInKeys,
  );
  /** How the player can sign in (sent to them only). */
  const accountOf = (id: number): Account => ({
    hasPassword: store.hasPassword(id),
    email: store.emailOf(id),
    pendingEmail: store.pendingEmail(id),
    logins: store.loginsOf(id),
    ...(store.nameLocked(id) && { nameLocked: true as const }),
  });
  /** Tells the player's open devices how they can sign in now. */
  const accountChanged = (id: number) => io.to(`p:${id}`).emit('me', { ...ownStats(id), account: accountOf(id) });
  /** Why a username can't be had (by the player `by`, or by someone new), if it can't. */
  const nameRefused = (username: string, by?: Player): { status: number; error: PlainKey } | null => {
    if (!USERNAME_RE.test(username)) return { status: 400, error: 'Use 3–20 letters, numbers, dots, dashes or underscores.' };
    const unfit = nameProblem(username);
    if (unfit) return { status: 400, error: unfit };
    // One with rights is only for the account that had it, or if there's none, for one signing up with it.
    const name = username.toLowerCase();
    const kept = namesWithRights.has(name) && (by ? !goesBy(by, new Set([name])) : !!store.playerByAnyName(name));
    return kept || store.nameTaken(username, by?.id) ? { status: 409, error: 'That name is taken.' } : null;
  };
  /** A player has another username now: their screens and the leaderboards show it. */
  const renamed = (id: number) => {
    const { username } = store.playerById(id)!;
    for (const s of io.sockets.sockets.values()) if (s.data.player?.id === id) s.data.player.username = username;
    accountChanged(id);
    boardCache.clear();
    scheduleLeaderboard();
  };

  /** Ends the live connections of signed-out devices so they stop drawing immediately. */
  const disconnectSessions = (playerId: number, keep?: string) => {
    const keepHash = keep ? hashToken(keep) : null;
    for (const s of io.sockets.sockets.values()) {
      if (s.data.player?.id === playerId && s.data.tokenHash !== keepHash && !store.playerByTokenHash(s.data.tokenHash)) {
        s.disconnect(true);
      }
    }
  };

  // ---------- HTTP API ----------
  /**
   * What a player may do: testing tools are for development only;
   * the accounts in `locationTesters` may also set their location by hand, from anywhere.
   */
  const perksFor = (player?: Player) => {
    const tools = opts.devLocationAllowed;
    return {
      simulate: tools || isTester(player),
      maxAccuracy: tools ? opts.relaxedAccuracyMeters : opts.maxAccuracyMeters,
      drawAccuracy: tools ? Math.max(drawAccuracy, opts.relaxedAccuracyMeters) : drawAccuracy,
    };
  };

  app.get('/api/config', (req, res) => {
    const perks = perksFor();
    res.json({
      ...publicConfig,
      app: { ...publicConfig.app, alerts: !!push?.ready },
      devLocationAllowed: perks.simulate,
      maxAccuracyMeters: perks.maxAccuracy,
      site: siteUrl(req),
    } satisfies ServerConfig);
  });

  app.post('/api/register', async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = req.body?.password;
    const refused = nameRefused(username);
    // (Whether a name is taken is told last, to those who may sign up.)
    if (refused?.status === 400) return res.status(400).json({ error: say(req)(refused.error) });
    if (!validPassword(password)) return res.status(400).json({ error: say(req)('Use a password of at least {n} characters.', { n: PASSWORD_MIN }) });
    // An email is optional (and only taken where email is set up): a link is sent to confirm it.
    const rawEmail = emailOn ? String(req.body?.email ?? '').trim() : '';
    const email = rawEmail ? emailAddress(rawEmail) : null;
    if (rawEmail && !email) return res.status(400).json({ error: say(req)("That email address doesn't look right."), field: 'email' });
    // Sign-ups from the computer running the server are never limited; visitors are. Counted before
    // the slow part, so a burst of sign-ups sent at once can't all get through.
    const local = isDirectLocal(req.socket.remoteAddress, req.headers);
    const ip = visitor(req);
    const now = Date.now();
    const wait = local ? 0 : signupByIp.retryAfter(ip, now);
    if (wait) return tooMany(res, wait);
    if (refused) return res.status(refused.status).json({ error: say(req)(refused.error) });
    const { problem } = inviterNamed(req.body?.friend, say(req));
    if (problem) return res.status(400).json({ error: problem, field: 'friend' });
    if (!local) signupByIp.record(ip, now);
    let p: ReturnType<Store['createPlayer']>;
    let inviter: Player | undefined;
    try {
      const hash = await hashPassword(password);
      // (Looked up only now: the friend's account may have gone meanwhile.)
      inviter = inviterNamed(req.body?.friend, say(req)).inviter;
      p = store.createPlayer(username, hash, inviter, playsApart(req));
    } catch (e) {
      if (!local) signupByIp.forgive(ip, now);
      if (/UNIQUE/i.test(String((e as Error).message))) return res.status(409).json({ error: say(req)('That name is taken.') });
      console.error(`[register] ${(e as Error).message}`);
      return res.status(500).json({ error: say(req)("Couldn't make the account just now. Try again.") });
    }
    hasJoined(p, inviter);
    if (email) await askToConfirm(req, p, email).catch(() => {});
    res.json({ ...authResult(p, p.token), ...invitedAs(inviter) } satisfies AuthResult);
  });

  /**
   * Playing without signing up: an account with a made-up name, for someone who has tapped Start drawing
   * (`friend`: whose invitation they have; `apart`: not on that friend's team). The login on their phone
   * is the only way into it until they add another (see Store.unsaved).
   */
  app.post('/api/start', (req, res) => {
    const t = say(req);
    const { inviter, problem } = inviterNamed(req.body?.friend, t);
    if (problem) return res.status(400).json({ error: problem, field: 'friend' });
    const local = isDirectLocal(req.socket.remoteAddress, req.headers);
    const ip = visitor(req);
    const wait = local ? 0 : signupByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    if (!local) signupByIp.record(ip);
    const p = store.createPlayer(madeUpName(t.lang, (name) => !nameRefused(name)), null, inviter, playsApart(req));
    hasJoined(p, inviter);
    res.json({ ...authResult(p, p.token), created: true, ...invitedAs(inviter) } satisfies AuthResult);
  });

  /**
   * The app was opened on a phone for the first time: only counted, for the owner's weekly summary (see
   * ownerMail.ts). Nothing about the phone or who has it is sent or kept.
   */
  const opensByIp = new Throttle(20, 3600_000);
  app.post('/api/opened', (req, res) => {
    const ip = visitor(req);
    if (!opensByIp.retryAfter(ip)) {
      opensByIp.record(ip);
      store.setState(OPENED, (store.state(OPENED) ?? 0) + 1);
    }
    res.json({ ok: true });
  });

  /**
   * Logged in on a phone that was playing without an account anyone can log in to (`from` in the
   * request: its login): what it drew comes along.
   */
  const bringAlong = (req: Request, into: Player) => {
    const from = store.playerByToken(String(req.body?.from ?? ''));
    if (from && from.id !== into.id && store.unsaved(from.id)) moveInto(from, into);
  };

  app.post('/api/login', async (req, res) => {
    // A username (also one they had before, while nobody else has it), or the account's confirmed email.
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const byEmail = username.includes('@');
    const ip = visitor(req);
    const named = byEmail ? store.playerByEmail(username) : store.playerByAnyName(username)?.player;
    const row = named && store.authRow(named.username);
    // Limited per account (whichever name or email was typed for it) and per visitor, counting each
    // try before the slow check so that tries sent all at once are limited too.
    const account = row ? String(row.id) : null;
    const now = Date.now();
    const wait = Math.max(loginByIp.retryAfter(ip, now), account ? loginByName.retryAfter(account, now) : 0);
    if (wait) return tooMany(res, wait);
    loginByIp.record(ip, now);
    if (account) loginByName.record(account, now);
    // (As slow whether or not the account exists.)
    if (!row || !(await checkPassword(password, row.password_hash))) {
      return res.status(401).json({ error: say(req)(byEmail ? 'Wrong email or password.' : 'Wrong username or password.') });
    }
    loginByName.reset(account!);
    loginByIp.forgive(ip, now);
    const token = store.createSession(row.id);
    bringAlong(req, row);
    res.json(authResult(row, token));
  });

  app.post('/api/logout', (req, res) => {
    const token = tokenOf(req);
    const player = store.playerByToken(token);
    store.deleteSession(token);
    if (player) disconnectSessions(player.id);
    res.json({ ok: true });
  });

  /**
   * Set a password (accounts made before passwords existed) or change it (needs the current one).
   * Changing it signs out every other device.
   */
  app.post('/api/password', async (req, res) => {
    const token = tokenOf(req);
    const player = store.playerByToken(token);
    if (!player) return unknown(res);
    const { password, current } = req.body ?? {};
    if (!validPassword(password)) return res.status(400).json({ error: say(req)('Use a password of at least {n} characters.', { n: PASSWORD_MIN }) });
    const existing = store.passwordHash(player.id);
    if (existing) {
      const key = String(player.id);
      const now = Date.now();
      const wait = passwordByPlayer.retryAfter(key, now);
      if (wait) return tooMany(res, wait);
      passwordByPlayer.record(key, now);
      if (!(await verifyPassword(String(current ?? ''), existing))) {
        return res.status(403).json({ error: say(req)('Your current password is wrong.') });
      }
      passwordByPlayer.reset(key);
    }
    store.setPasswordHash(player.id, await hashPassword(password));
    if (existing) {
      store.deleteOtherSessions(player.id, token);
      disconnectSessions(player.id, token);
    }
    accountChanged(player.id);
    res.json({ ok: true, signedOutOthers: !!existing });
  });

  /**
   * Change your username, to one nobody has; anyone can have your old one then. Not if whoever looks
   * after the game gave you the one you have.
   */
  app.post('/api/account/username', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    if (store.nameLocked(player.id)) {
      return res.status(403).json({ error: say(req)("The game's owner gave you this username, so you can't change it.") });
    }
    const username = String(req.body?.username ?? '').trim();
    const refused = nameRefused(username, player);
    if (refused) return res.status(refused.status).json({ error: say(req)(refused.error) });
    if (username !== player.username) {
      // (Until a day after the change before the last.)
      const wait = (store.nameChangedAt(player.id, NAME_CHANGES - 1) ?? 0) + 24 * 3600_000 - Date.now();
      if (wait > 0) {
        const again = { times: NAME_CHANGES, n: Math.ceil(wait / 3600_000) };
        return res.status(429).json({ error: say(req)('You can change your username {times} times a day. Try again in {n} {n|hour|hours}.', again) });
      }
      if (!store.rename(player.id, username)) return res.status(409).json({ error: say(req)('That name is taken.') });
      store.forgetOldNames(player.id, FORMER_NAMES_KEPT, namesWithRights);
      renamed(player.id);
      console.log('[account] a player changed their username');
    }
    res.json({ username, account: accountOf(player.id) });
  });

  /**
   * Delete your account, and everything it made (see Store.deletePlayer). To be sure it's you:
   * your password, or for an account without one, your username typed out.
   */
  app.post('/api/account/delete', async (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const hash = store.passwordHash(player.id);
    if (hash) {
      const key = String(player.id);
      const now = Date.now();
      const wait = passwordByPlayer.retryAfter(key, now);
      if (wait) return tooMany(res, wait);
      passwordByPlayer.record(key, now);
      if (!(await verifyPassword(String(req.body?.password ?? ''), hash))) {
        return res.status(403).json({ error: say(req)('Your password is wrong.'), field: 'password' });
      }
      passwordByPlayer.reset(key);
    } else if (String(req.body?.username ?? '').trim().toLowerCase() !== player.username.toLowerCase()) {
      return res.status(400).json({ error: say(req)('Type your username, {name}, to confirm.', { name: player.username }), field: 'username' });
    }
    // (Deleted meanwhile, e.g. from another device: done already.)
    if (!store.playerById(player.id)) return res.json({ ok: true });
    deleteAccount(player.id);
    res.json({ ok: true });
  });

  // ---------- alerts on the iPhone (see alerts.ts) ----------
  /**
   * This phone gets them from now on: `device` is the address Apple gave it, `zone` its time zone, and
   * `kinds` what about (not given, by the app's version 1.1: only land that was taken).
   */
  app.post('/api/alerts', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    if (!push?.ready) return res.status(503).json({ error: say(req)("Alerts aren't available right now.") });
    const device = String(req.body?.device ?? '').toLowerCase();
    if (!/^[0-9a-f]{32,200}$/.test(device)) return res.status(400).json({ error: "Your iPhone's address for alerts isn't right." });
    const asked: unknown = req.body?.kinds;
    const all = isAdmin(player) ? ALERT_KINDS : ALERT_KINDS.filter((k) => !OWNER_ALERTS.includes(k));
    const kinds = Array.isArray(asked) ? all.filter((k) => asked.includes(k)) : undefined;
    if (kinds && !kinds.length) return res.status(400).json({ error: 'Alerts about what?' });
    store.addPushDevice(tokenOf(req), device, player.id, knownZone(req.body?.zone), kinds, say(req).lang);
    res.json({ ok: true });
  });
  /** This phone gets no more. */
  app.post('/api/alerts/off', (req, res) => {
    store.dropPushDeviceOf(tokenOf(req));
    res.json({ ok: true });
  });
  /** The last alert the player got, for the app to show where it was (that isn't sent through Apple). */
  app.get('/api/alerts/last', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const alert = store.lastAlert(player.id);
    res.json({ alert: alert && ({ ...alert, friends: store.friendsNamed(player.id, alert.friends), replay: store.lostPieces(player.id, alert.at) } satisfies LandAlert) });
  });
  /** One to this phone in a few seconds, to see that they work: for whoever looks after or tests the game. */
  app.post('/api/alerts/test', async (req, res) => {
    const player = playerOf(req);
    if (!isAdmin(player) && !isTester(player)) return res.status(403).json({ error: "Only the game's owner can do that." });
    const device = store.pushDeviceOf(tokenOf(req));
    if (!landAlerts || !device) return res.status(400).json({ error: say(req)('Alerts are off on this phone.') });
    const t = say(req);
    const result = await landAlerts.test(device, t);
    if (result === 'sent') return res.json({ ok: true });
    res.status(502).json({
      error: t(result === 'gone' ? "Apple doesn't know this phone's address. Turn alerts off and on again." : "Apple didn't take the alert. Try again later."),
    });
  });

  // ---------- keeping the game friendly: reports, and the owner's tools ----------
  const reportsByPlayer = new Throttle(20, 24 * 3600_000);
  const REASONS: ReportReason[] = ['name', 'cheating', 'other'];
  /**
   * The player a request is about: by username, and by their key too, which the app sends since
   * version 1.3. They may have changed their username since, and somebody else may have it now.
   */
  const playerMeant = ({ username, key }: { username?: unknown; key?: unknown } = {}) =>
    store.playerByAnyName(String(username ?? '').trim(), typeof key === 'string' ? key : undefined)?.player;
  /** Report a player: an offensive username, cheating (a faked location), or something else. */
  app.post('/api/report', (req, res) => {
    const me = playerOf(req);
    if (!me) return res.status(401).json({ error: say(req)('Log in to report a player.') });
    const target = playerMeant(req.body);
    if (!target) return res.status(404).json({ error: say(req)('No such player.') });
    if (target.id === me.id) return res.status(400).json({ error: say(req)("You can't report yourself.") });
    const reason = REASONS.find((r) => r === req.body?.reason);
    if (!reason) return res.status(400).json({ error: say(req)('Pick a reason.') });
    const key = String(me.id);
    const wait = reportsByPlayer.retryAfter(key);
    if (wait) return tooMany(res, wait);
    reportsByPlayer.record(key);
    store.report(target.id, me.id, reason, String(req.body?.note ?? '').trim().slice(0, 300));
    console.log(`[report] a player was reported (${reason})`);
    res.json({ ok: true });
  });

  // ---------- friends ----------
  /** (So that a script can't ask everyone: nobody gets here by hand.) */
  const asksByPlayer = new Throttle(200, 24 * 3600_000);
  /** Your friends, who wants to be one, and who you have asked. (Nobody else can see them.) */
  app.get('/api/friends', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    res.json(friendsOf(player.id));
  });
  /**
   * Asks a player to be friends, by username (and their key: see playerMeant), or says yes to one who has
   * asked. If the other one has said no to them before, or has blocked them, they aren't told.
   */
  app.post('/api/friends', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const t = say(req);
    const typed = String(req.body?.username ?? '').trim().replace(/^@/, '');
    if (!typed) return res.status(400).json({ error: t('Enter your friend’s username.') });
    const friend = playerMeant({ username: typed, key: req.body?.key });
    if (!friend) return res.status(404).json({ error: t('There’s no player called {name}. Check the spelling.', { name: typed.slice(0, 20) }) });
    if (friend.id === player.id) return res.status(400).json({ error: t('That’s your own username.') });
    const key = String(player.id);
    const wait = asksByPlayer.retryAfter(key);
    if (wait) return tooMany(res, wait);
    const { state, news } = store.askFriend(player.id, friend.id, clock());
    if (news) {
      asksByPlayer.record(key);
      tellFriends(friend.id, { username: player.username, now: state === 'friends' ? 'friends' : 'asks' });
      tellFriends(player.id); // (their other devices)
      void friendAlerts?.tick().catch(alertsFailed);
    }
    res.json({ username: friend.username, state, friends: friendsOf(player.id) } satisfies FriendAsked);
  });
  /** What a player does about another one, whatever there is between them. */
  const aboutFriend = (path: string, act: (player: Player, other: Player, req: Request) => void) =>
    app.post(path, (req, res) => {
      const player = playerOf(req);
      if (!player) return unknown(res);
      const other = playerMeant(req.body);
      if (!other || other.id === player.id) return res.status(404).json({ error: say(req)('No such player.') });
      const were = store.friendsOf(player.id);
      act(player, other, req);
      // (Whoever is refused isn't told. Without a friend, or a request to them, their list has changed.)
      if (were.friends.includes(other.id) || were.asked.includes(other.id)) tellFriends(other.id);
      tellFriends(player.id);
      res.json(friendsOf(player.id));
    });
  /** Not friends any more, a request taken back, or one refused. */
  aboutFriend('/api/friends/drop', (player, other) => store.dropFriend(player.id, other.id));
  /**
   * Blocked in the app (`on`: false, unblocked). It hides their name there (see blocked.ts); here, it
   * keeps their requests away.
   */
  aboutFriend('/api/friends/block', (player, other, req) => store.blockFriend(player.id, other.id, req.body?.on !== false));

  /** (So that a script can't try out addresses all day. The app asks when Friends is opened.) */
  const looksByPlayer = new Throttle(50, 24 * 3600_000);
  /** Whether a player looks for friends in their contacts: only then can others find them in theirs. */
  app.post(`${CONTACTS_PATH}/on`, (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    store.setFindable(player.id, req.body?.on === true);
    tellFriends(player.id); // (their other devices)
    res.json(friendsOf(player.id));
  });
  /**
   * Which players are in someone's contacts, by the codes of the addresses there (shared/contacts.ts).
   * The codes are forgotten with the answer: neither kept nor logged.
   */
  app.post(CONTACTS_PATH, express.json({ limit: '256kb' }), (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    if (!store.isFindable(player.id)) return res.json({ on: false, found: [] } satisfies FromContacts);
    const key = String(player.id);
    const wait = looksByPlayer.retryAfter(key);
    if (wait) return tooMany(res, wait);
    looksByPlayer.record(key);
    const sent: unknown = req.body?.codes;
    const codes = new Set(Array.isArray(sent) ? sent.slice(0, MAX_CONTACTS).filter(isContactCode) : []);
    const codeOf = new Map<number, string>();
    if (codes.size) {
      for (const { id, email } of store.toBeFoundBy(player.id)) {
        const code = contactCode(email);
        if (code && codes.has(code)) codeOf.set(id, code);
      }
    }
    const rows = store.playersWithPixels([...codeOf.keys()]);
    const found = store.listed(rows).map((p, i) => ({ code: codeOf.get(rows[i].id)!, player: p }));
    res.json({ on: true, found } satisfies FromContacts);
  });

  /** Whoever asks, if they look after the game (otherwise answered no). */
  const adminOf = (req: Request, res: Response) => {
    const p = playerOf(req);
    if (!isAdmin(p)) res.status(403).json({ error: "Only the game's owner can do that." });
    return isAdmin(p) ? p! : null;
  };
  /** The player a tool is used on. */
  const namedPlayer = (req: Request, res: Response) => {
    const p = playerMeant(req.body);
    if (!p) res.status(404).json({ error: say(req)('No such player.') });
    return p ?? null;
  };
  /**
   * The player a tool that changes an account is used on: never one who also looks after the game
   * (so one of them can't rename, remove or get into another's account), nor yourself (your
   * profile has your own tools).
   */
  const targetOf = (req: Request, res: Response, admin: { id: number }) => {
    const p = namedPlayer(req, res);
    if (!p) return null;
    if (p.id === admin.id) res.status(400).json({ error: 'Use your own profile for your own account.' });
    else if (isAdmin(p)) res.status(403).json({ error: 'Not on an account that looks after the game.' });
    else return p;
    return null;
  };
  /** What the owner sees about a player besides their profile: the reports about them, and their names. */
  const caseOf = (p: Player): ReportedPlayer => {
    const formerly = store.formerNames(p.id);
    return {
      username: p.username, key: store.playerKey(p.id), team: p.team, reports: [],
      ...(formerly.length && { formerly }),
      ...(store.nameLocked(p.id) && { nameLocked: true as const }),
    };
  };
  const reportOf = (r: ReportRow) => ({ reason: r.reason, note: r.note, at: r.at, by: r.reporter });
  /** Players' reports, by reported player (the most recently reported first). */
  app.get('/api/admin/reports', (req, res) => {
    if (!adminOf(req, res)) return;
    const players = new Map<number, ReportedPlayer>();
    for (const r of store.reports()) {
      let p = players.get(r.id);
      if (!p) players.set(r.id, (p = caseOf({ id: r.id, username: r.player, team: r.team })));
      p.reports.push(reportOf(r));
    }
    res.json({ players: [...players.values()] });
  });
  /** One player, by a username they have (or had, if nobody else does): the reports about them, if any, and their names. */
  app.get('/api/admin/players/:username', (req, res) => {
    if (!adminOf(req, res)) return;
    const p = playerMeant({ username: req.params.username, key: req.query.key });
    if (!p) return res.status(404).json({ error: say(req)('No such player.') });
    const reports = store.reports().filter((r) => r.id === p.id).map(reportOf);
    res.json({ player: { ...caseOf(p), reports } });
  });
  /**
   * Gives a player a plain new name (for an offensive one): `to`, or "player" and 4 digits. They can't
   * change it themselves then (see unlock-name), and nobody else can have the old one.
   */
  app.post('/api/admin/rename', (req, res) => {
    const admin = adminOf(req, res);
    if (!admin) return;
    const target = targetOf(req, res, admin);
    if (!target) return;
    let to = String(req.body?.to ?? '').trim();
    const refused = to && nameRefused(to, target);
    if (refused) return res.status(refused.status).json({ error: say(req)(refused.error) });
    for (let i = 0; !to && i < 50; i++) {
      const name = `player${1000 + Math.floor(Math.random() * 9000)}`;
      if (!store.nameTaken(name)) to = name;
    }
    if (!to || !store.rename(target.id, to, true)) return res.status(409).json({ error: say(req)('That name is taken.') });
    store.dismissReports(target.id);
    renamed(target.id);
    console.log('[admin] a player was renamed');
    res.json({ ok: true, username: to });
  });
  /** Lets a player who was given a plain name pick one of their own again, or go back to the one taken away. */
  app.post('/api/admin/unlock-name', (req, res) => {
    if (!adminOf(req, res)) return;
    const target = namedPlayer(req, res);
    if (!target) return;
    store.unlockName(target.id);
    accountChanged(target.id);
    res.json({ ok: true });
  });
  /** Removes a player: their account is deleted, as if they had deleted it themselves. */
  app.post('/api/admin/remove', (req, res) => {
    const admin = adminOf(req, res);
    if (!admin) return;
    const target = targetOf(req, res, admin);
    if (!target) return;
    deleteAccount(target.id);
    res.json({ ok: true });
  });
  /** Forgets the reports about a player (looked at, nothing to do): anyone's, yours included. */
  app.post('/api/admin/dismiss', (req, res) => {
    if (!adminOf(req, res)) return;
    const target = namedPlayer(req, res);
    if (!target) return;
    store.dismissReports(target.id);
    res.json({ ok: true });
  });
  /**
   * A link to set a new password, for a player who forgot theirs and got in touch: without a
   * confirmed email there is no other way back into an account. It works once, for a day, and
   * isn't sent anywhere: the owner passes it on, once sure the account is the player's.
   */
  app.post('/api/admin/reset-link', (req, res) => {
    const admin = adminOf(req, res);
    if (!admin) return;
    const target = targetOf(req, res, admin);
    if (!target) return;
    const site = siteUrl(req);
    if (!site) return res.status(503).json({ error: "This server doesn't know its own address (PUBLIC_URL)." });
    // (Tied to no address, unlike an emailed one: see /api/password/reset.)
    const token = store.createEmailLink(target.id, 'reset', '', 24 * 3600_000);
    console.log('[admin] a password reset link was made');
    res.json({ ok: true, url: `${site}/?reset=${token}` });
  });

  // ---------- email: confirming an address, and resetting a forgotten password ----------
  /**
   * Asks the player to confirm an address: a link to it, for a day. An address that is already
   * another account's gets a note saying so instead (the link is never sent, so it can't be used):
   * the player sees the same either way, so trying addresses doesn't tell who plays.
   */
  const askToConfirm = async (req: Request, p: Player, email: string) => {
    const site = siteUrl(req);
    if (!mailer || !site) throw new Error('email is off');
    const token = store.createEmailLink(p.id, 'confirm', email, 24 * 3600_000);
    // (However many accounts ask, an address gets only a few of these an hour.)
    const now = Date.now();
    const to = email.toLowerCase();
    if (mailTo.retryAfter(to, now)) return;
    mailTo.record(to, now);
    try {
      const has = store.playerByEmail(email);
      await mailer(has ? takenMail({ ...has, email }, site) : confirmMail({ ...p, email, lang: say(req).lang }, site, `${site}/?confirm=${token}`, !!newsMail));
    } catch (e) {
      console.warn(`[mail] could not send a confirmation link: ${(e as Error).message}`);
      store.cancelPendingEmail(p.id);
      throw e;
    }
  };

  /** Add or change your email (a link to confirm it is sent), or remove it (email: null). */
  app.post('/api/email', async (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    if (req.body?.email === null || req.body?.email === '') {
      store.removeEmail(player.id);
      accountChanged(player.id);
      return res.json({ ok: true, account: accountOf(player.id) });
    }
    if (!emailOn) return res.status(503).json({ error: say(req)('Email is not set up on this server.') });
    const email = emailAddress(String(req.body?.email ?? ''));
    if (!email) return res.status(400).json({ error: say(req)("That email address doesn't look right.") });
    const owner = store.playerByEmail(email);
    if (owner?.id === player.id) {
      // Nothing to confirm (and a change that was waiting is off). An error, because the app says "We
      // sent a link" to anything else.
      store.cancelPendingEmail(player.id);
      accountChanged(player.id);
      return res.status(409).json({ error: say(req)("That's already your email, and it's confirmed.") });
    }
    const wait = mailByPlayer.retryAfter(String(player.id));
    if (wait) return tooMany(res, wait);
    mailByPlayer.record(String(player.id));
    try {
      await askToConfirm(req, player, email);
    } catch {
      return res.status(502).json({ error: say(req)("Couldn't send the email. Try again later.") });
    }
    accountChanged(player.id);
    res.json({ ok: true, account: accountOf(player.id) });
  });

  /** Forget an address that hasn't been confirmed yet. */
  app.post('/api/email/cancel', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    store.cancelPendingEmail(player.id);
    accountChanged(player.id);
    res.json({ ok: true, account: accountOf(player.id) });
  });

  /** The link in a confirmation email (it works without being signed in on this device). */
  app.post('/api/email/confirm', (req, res) => {
    const link = store.useEmailLink(String(req.body?.token ?? ''), 'confirm');
    if (!link) return res.status(400).json({ error: say(req)('This link has expired or was already used. Ask for a new one in your profile.') });
    if (!store.setEmail(link.playerId, link.email, say(req).lang)) return res.status(409).json({ error: say(req)('That email is already used by another account.') });
    store.cancelPendingEmail(link.playerId);
    accountChanged(link.playerId);
    res.json({ ok: true, email: link.email });
  });

  /**
   * Forgot your password: a link to reset it goes to the account's confirmed email (by username or
   * email). The answer is the same either way, so it doesn't tell who has an account.
   */
  app.post('/api/password/forgot', async (req, res) => {
    if (!emailOn) return res.status(503).json({ error: say(req)('Resetting a password by email is not set up on this server.') });
    const ip = visitor(req);
    const wait = mailByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    mailByIp.record(ip);
    const login = String(req.body?.login ?? '').trim().slice(0, 254);
    const p = login.includes('@') ? store.playerByEmail(login) : login ? store.playerByAnyName(login)?.player : undefined;
    const email = p && store.emailOf(p.id);
    const site = siteUrl(req);
    if (p && email && site && !mailByPlayer.retryAfter(String(p.id))) {
      mailByPlayer.record(String(p.id));
      const token = store.createEmailLink(p.id, 'reset', email, 3600_000);
      // Not waited for, so the answer takes as long whether or not the account exists.
      void mailer!(resetMail({ ...p, email, lang: say(req).lang }, site, `${site}/?reset=${token}`)).catch((e: Error) =>
        console.warn(`[mail] could not send a password reset link: ${e.message}`),
      );
    }
    res.json({ ok: true });
  });

  /** The link in a reset email: sets the new password, signs out every device and signs in this one. */
  app.post('/api/password/reset', async (req, res) => {
    const password = req.body?.password;
    if (!validPassword(password)) return res.status(400).json({ error: say(req)('Use a password of at least {n} characters.', { n: PASSWORD_MIN }) });
    const link = store.useEmailLink(String(req.body?.token ?? ''), 'reset');
    const player = link && store.playerById(link.playerId);
    // (An emailed link only while the address it went to is still the account's. The owner's
    // links, for players who got in touch, went to no address.)
    if (!link || !player || (link.email !== '' && store.emailOf(player.id)?.toLowerCase() !== link.email.toLowerCase())) {
      return res.status(400).json({ error: say(req)('This link has expired or was already used. Ask for a new one.') });
    }
    store.setPasswordHash(player.id, await hashPassword(password));
    store.deleteAllSessions(player.id);
    disconnectSessions(player.id);
    // (Set on the server's own page, the player logs in to the app with it: see pages.ts.)
    if (req.body?.logIn === false) return res.json({ ok: true, username: player.username });
    res.json(authResult(player, store.createSession(player.id)));
  });

  // ---------- Google and Apple ----------
  /** Google and Apple accounts signing in for the first time, waiting for a username (by ticket). */
  const newcomers = new Map<string, { id: Identity; until: number; apple: Promise<string | null> | null }>();
  const providerOf = (v: string): LoginProvider | null => (v === 'google' || v === 'apple' ? v : null);
  const nameFor = (id: Identity, hint: unknown) => {
    const from = (typeof hint === 'string' && hint.trim()) || id.name || id.email?.split('@')[0] || '';
    let base = from.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_.-]+/g, '').slice(0, 15);
    if (base.length < 3) base = `player${base}`.slice(0, 15);
    if (nameProblem(base)) base = 'player';
    if (!nameRefused(base)) return base;
    for (let i = 0; i < 50; i++) {
      const name = `${base}${1000 + Math.floor(Math.random() * 9000)}`;
      if (!nameRefused(name)) return name;
    }
    return '';
  };
  /** An address a provider vouches for becomes the account's email, if it has none and nobody else has it. */
  const adoptEmail = (playerId: number, email: string | null, lang: Lang) => {
    if (email && !store.emailOf(playerId) && !store.playerByEmail(email)) store.setEmail(playerId, email, lang);
  };
  const verifyIdentity = async (req: Request, res: Response, provider: LoginProvider | null) => {
    if (!provider) {
      res.status(404).json({ error: 'Unknown sign-in.' });
      return null;
    }
    const ip = visitor(req);
    const now = Date.now();
    const wait = loginByIp.retryAfter(ip, now);
    if (wait) {
      tooMany(res, wait);
      return null;
    }
    loginByIp.record(ip, now);
    try {
      const id = await idTokens.verify(provider, req.body?.token);
      loginByIp.forgive(ip, now);
      return id;
    } catch (e) {
      res.status(e instanceof SignInError ? 401 : 500).json({ error: say(req)(e instanceof SignInError ? e.why : 'Sign-in failed.') });
      return null;
    }
  };

  /**
   * Signed in with Apple in the iPhone app: trades the one-time code that came with it for Apple's
   * token for ending the connection one day (see apple.ts). Nobody waits for it, and signing in
   * works without.
   */
  const appleToken = (id: Identity, code: unknown): Promise<string | null> | null => {
    if (!appleAccess || id.provider !== 'apple' || id.audience !== APP_BUNDLE_ID) return null;
    if (typeof code !== 'string' || !code || code.length > 2048) return null;
    return appleAccess.exchange(id.audience, code).catch((e: Error) => {
      console.warn(`[apple] could not get the token for disconnecting a player later: ${e.message}`);
      return null;
    });
  };
  const endAppleAccess = (clientId: string, token: string) =>
    void appleAccess?.revoke(clientId, token).catch((e: Error) => console.warn(`[apple] could not disconnect a player: ${e.message}`));
  /** Keeps that token with the account (or, if Apple no longer opens it by then, uses it at once). */
  const keepAppleToken = (playerId: number, id: Identity, token: Promise<string | null> | null) =>
    void token
      ?.then((t) => {
        if (!t) return;
        if (store.playerByLogin(id.provider, id.subject)?.id === playerId) store.setAppleToken(playerId, id.subject, id.audience, t);
        else endAppleAccess(id.audience, t);
      })
      .catch((e: Error) => console.warn(`[apple] ${e.message}`));

  /** A first sign-in with Google or Apple, with the username picked: makes the account. */
  app.post('/api/signin/finish', async (req, res) => {
    const pending = newcomers.get(String(req.body?.ticket ?? ''));
    if (!pending || pending.until < Date.now()) return res.status(400).json({ error: say(req)('That took too long. Sign in again.'), expired: true });
    const username = String(req.body?.username ?? '').trim();
    const refused = nameRefused(username);
    if (refused) return res.status(refused.status).json({ error: say(req)(refused.error) });
    const { inviter, problem } = inviterNamed(req.body?.friend, say(req));
    if (problem) return res.status(400).json({ error: problem, field: 'friend' });
    const local = isDirectLocal(req.socket.remoteAddress, req.headers);
    const ip = visitor(req);
    const wait = local ? 0 : signupByIp.retryAfter(ip);
    if (wait) return tooMany(res, wait);
    // (Signed in some other way meanwhile, e.g. in another tab: that account.)
    const already = store.playerByLogin(pending.id.provider, pending.id.subject);
    if (already) {
      newcomers.delete(String(req.body.ticket));
      keepAppleToken(already.id, pending.id, pending.apple);
      return res.json(authResult(already, store.createSession(already.id)));
    }
    let p: ReturnType<Store['createPlayer']>;
    try {
      p = store.createPlayer(username, null, inviter, playsApart(req));
    } catch (e) {
      if (/UNIQUE/i.test(String((e as Error).message))) return res.status(409).json({ error: say(req)('That name is taken.') });
      console.error(`[signin] ${(e as Error).message}`);
      return res.status(500).json({ error: say(req)("Couldn't make the account just now. Try again.") });
    }
    newcomers.delete(String(req.body.ticket));
    if (!local) signupByIp.record(ip);
    store.addLogin(pending.id.provider, pending.id.subject, p.id);
    keepAppleToken(p.id, pending.id, pending.apple);
    adoptEmail(p.id, pending.id.email, say(req).lang);
    hasJoined(p, inviter);
    res.json({ ...authResult(p, p.token), created: true, ...invitedAs(inviter) } satisfies AuthResult);
  });

  /** Sign in with Google or Apple: the account it opens, or (the first time) a username to pick. */
  app.post('/api/signin/:provider', async (req, res) => {
    const id = await verifyIdentity(req, res, providerOf(req.params.provider));
    if (!id) return;
    let p = store.playerByLogin(id.provider, id.subject);
    // An account with that confirmed email: the same person, so it opens that one from now on.
    if (!p && id.email) {
      p = store.playerByEmail(id.email);
      if (p) store.addLogin(id.provider, id.subject, p.id);
    }
    const apple = appleToken(id, req.body?.code);
    if (p) {
      keepAppleToken(p.id, id, apple);
      const token = store.createSession(p.id);
      bringAlong(req, p);
      return res.json(authResult(p, token) satisfies SignInReply);
    }
    const now = Date.now();
    for (const [k, v] of newcomers) if (v.until < now) newcomers.delete(k);
    if (newcomers.size > 10_000) newcomers.clear(); // memory guard
    const ticket = newToken();
    newcomers.set(ticket, { id, until: now + 15 * 60_000, apple });
    res.json({ needsName: true, ticket, suggestion: nameFor(id, req.body?.name), email: id.email } satisfies SignInReply);
  });

  /** Lets your Google or Apple account open this account too. */
  app.post('/api/signin/:provider/link', async (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const id = await verifyIdentity(req, res, providerOf(req.params.provider));
    if (!id) return;
    // The account it opens already, if any: for someone playing without one, also by its confirmed email
    // (they have played before, on another phone, say). `opens`: which, as signing in with it would tell.
    const other =
      store.playerByLogin(id.provider, id.subject) ?? (id.email && store.unsaved(player.id) ? store.playerByEmail(id.email) : undefined);
    if (other && other.id !== player.id) {
      const error = say(req)('That {provider} account already opens another Paper.irl account.', { provider: id.provider === 'google' ? 'Google' : 'Apple' });
      return res.status(409).json({ error, opens: { username: other.username, team: other.team } satisfies OtherAccount });
    }
    store.addLogin(id.provider, id.subject, player.id);
    keepAppleToken(player.id, id, appleToken(id, req.body?.code));
    adoptEmail(player.id, id.email, say(req).lang);
    accountChanged(player.id);
    res.json({ ok: true, account: accountOf(player.id) });
  });

  /** Stops your Google or Apple account opening this one (not the last way to sign in). */
  app.post('/api/signin/:provider/unlink', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const provider = providerOf(req.params.provider);
    if (!provider) return res.status(404).json({ error: 'Unknown sign-in.' });
    const others = store.loginsOf(player.id).filter((l) => l !== provider);
    if (!store.hasPassword(player.id) && !others.length) {
      return res.status(400).json({ error: say(req)('Set a password first, so you can still log in.') });
    }
    const connections = provider === 'apple' ? store.appleTokens(player.id) : [];
    store.removeLogin(player.id, provider);
    for (const c of connections) endAppleAccess(c.clientId, c.token);
    accountChanged(player.id);
    res.json({ ok: true, account: accountOf(player.id) });
  });

  app.get('/api/me', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    res.json({ ...ownStats(player.id), account: accountOf(player.id) });
  });

  /** The shape of what you drew on a trip (not where in the world it is), for a picture to share. */
  app.get('/api/drawing', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const kept = tripNamed(player.id, Number(req.query.trip));
    const rows = kept?.shape.rows() ?? [];
    if (!kept || !rows.length) return res.status(404).json({ error: 'That drawing isn’t kept any more.' });
    res.json({ rows, meters: kept.meters } satisfies Drawing);
  });
  /** The loops a player closed on their trip (or the last one, for a while), after the one with id `after`. (Only for them.) */
  app.get('/api/loops', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const kept = tripNamed(player.id, Number(req.query.trip)), after = Number(req.query.after) || 0;
    res.json({ loops: kept?.loops.filter((l) => l.id > after) ?? [] } satisfies TripLoops);
  });

  /** Who invited you, and who you invited. (Nobody else can see either.) */
  app.get('/api/invites', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    res.json(invitesOf(player.id));
  });
  /**
   * The friend who invited you, from their username (or an old one), and their team, to pick yours. For
   * someone who has an account already, also whether they can still say so.
   */
  app.get('/api/inviter', (req, res) => {
    const t = say(req);
    const { inviter, problem } = inviterNamed(req.query.friend, t);
    if (!inviter) return res.status(400).json({ error: problem ?? t('Enter your friend’s username.'), field: 'friend' });
    const player = playerOf(req);
    const no = player && cannotJoin(player, inviter, t);
    if (no) return res.status(no.status).json({ error: no.error });
    res.json({ username: inviter.username, team: inviter.team } satisfies Friend);
  });
  /** You signed up without saying who invited you: join that friend's team after all, or (`apart`) play on another. */
  app.post('/api/invites', (req, res) => {
    const player = playerOf(req);
    if (!player) return unknown(res);
    const { inviter, problem } = inviterNamed(req.body?.friend, say(req));
    if (!inviter) return res.status(400).json({ error: problem ?? say(req)('Enter your friend’s username.') });
    const no = cannotJoin(player, inviter, say(req));
    if (no) return res.status(no.status).json({ error: no.error });
    const team = store.joinFriend(player, inviter, playsApart(req));
    // (Their open connections go on with the new team.)
    for (const s of io.sockets.sockets.values()) if (s.data.player?.id === player.id) s.data.player.team = team;
    phones.delete(player.id);
    io.to(`p:${player.id}`).emit('me', ownStats(player.id));
    tellJoined(inviter, { username: player.username, team });
    boardCache.clear();
    teamCache.clear();
    scheduleLeaderboard();
    res.json(invitesOf(player.id));
  });

  app.get('/api/players/:username', (req, res) => {
    const player = store.playerByName(req.params.username);
    if (!player) return res.status(404).json({ error: say(req)('No such player.') });
    res.json({ ...store.statsById(player.id), streakDays: streakDays(player.id) } satisfies PlayerStats);
  });

  /** World, all time: the live ownership counters (also pushed to every player as they change). */
  const worldBoard = (): Leaderboard => ({ scope: 'world', period: 'all', ...store.worldLeaderboard(BOARD_TOP) });

  /**
   * A board from all its rows (most first): the top players, team totals and the asking player's
   * place. `idle`: with players who have nothing on it, as far as there is room.
   */
  const finishBoard = (rows: BoardRow[], me: string | undefined, idle = false) => {
    const teams = noTeams();
    for (const r of rows) teams[r.team] = (teams[r.team] ?? 0) + r.value;
    const mine = me ? rows.find((r) => r.username === me) : undefined;
    const you = me
      ? mine
        ? { rank: 1 + rows.filter((r) => r.value > mine.value).length, value: mine.value }
        : { rank: null, value: 0 }
      : undefined;
    const top = rows.slice(0, BOARD_TOP);
    return { entries: store.listed(idle ? store.withIdle(top, BOARD_TOP) : top), teams, players: rows.length, you };
  };

  /** Counting a big board is work, so its rows are reused for a few seconds. */
  const boardCache = new Map<string, { at: number; rows: BoardRow[] }>();
  const cachedRows = (key: string, count: () => BoardRow[]) => {
    const ttl = opts.boardCacheMs ?? 10_000;
    const hit = boardCache.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.rows;
    const rows = count();
    boardCache.delete(key);
    boardCache.set(key, { at: Date.now(), rows });
    if (boardCache.size > 500) boardCache.delete(boardCache.keys().next().value!);
    return rows;
  };

  /** A leaderboard's time frame: the pixels it counts were drawn at or after `since` (0: any time). `key` is for the caches. */
  interface TimeFrame {
    period: Period;
    since: number;
    key: string;
  }
  /**
   * Today, this week, this month or this year, by the calendar in the time zone the app says it is in
   * (`zone`). Versions before that don't say, and call it "the past day", so that's what they get.
   */
  const timeFrame = (period: Period, zone: unknown): TimeFrame => {
    if (period === 'all') return { period, since: 0, key: period };
    if (zone === undefined) return { period, since: clock() - PERIOD_MS[period], key: period };
    const since = periodStart(period, knownZone(zone), clock());
    return { period, since, key: `since ${since}` };
  };

  /** Everyone, in a time frame (all time is the plain ownership counters). */
  function worldPeriodBoard({ period, since, key }: TimeFrame, me: string | undefined): Leaderboard {
    if (period === 'all') {
      const board = worldBoard();
      const s = me ? store.stats(me) : undefined;
      const you = s ? { rank: s.owned ? s.rank : null, value: s.owned } : undefined;
      return { ...board, you };
    }
    const rows = cachedRows(`world|${key}`, () => store.boardRows(since));
    return { scope: 'world', period, ...finishBoard(rows, me, true) };
  }

  /** You and your friends, wherever you all draw: everyone is on it, also at 0. */
  function friendsBoard({ period, since, key }: TimeFrame, player: Player): Leaderboard {
    const all = store.playersWithPixels([player.id, ...store.friendsOf(player.id).friends]);
    if (period === 'all') return { scope: 'friends', period, ...finishBoard(all, player.username) };
    const drawn = new Map(cachedRows(`world|${key}`, () => store.boardRows(since)).map((r) => [r.id, r.value]));
    const rows = all.map((r) => ({ ...r, value: drawn.get(r.id) ?? 0 })).sort((a, b) => b.value - a.value || a.username.localeCompare(b.username));
    return { scope: 'friends', period, ...finishBoard(rows, player.username) };
  }

  const countryCode = (key: string) => key.slice('country:'.length);

  /** A city or country board, for its area id (0: none found here). */
  function areaBoard(kind: 'city' | 'country', id: number, { period, since, key }: TimeFrame, me: string | undefined): Leaderboard {
    const row = store.areaById(id)!;
    const rows = cachedRows(`${kind}:${id}|${key}`, () => store.boardRows(since, { kind, id }));
    const shape = kind === 'city' ? store.shape(id) : undefined;
    const bbox = shape?.geometry ? ([shape.west, shape.south, shape.east, shape.north] as [number, number, number, number]) : undefined;
    return {
      scope: kind, period, ...finishBoard(rows, me),
      area: { id: kind === 'country' ? countryCode(row.key) : String(id), name: row.name, kind, ...(bbox && { bbox }) },
    };
  }

  const emptyBoard = (scope: BoardScope, period: Period, me: string | undefined, area: Leaderboard['area']): Leaderboard => ({
    scope, period, entries: [], teams: noTeams(), players: 0, you: me ? { rank: null, value: 0 } : undefined, area,
  });

  /** The city or country containing cell (x, y), in a time frame. */
  async function placeBoard(kind: 'city' | 'country', x: number, y: number, frame: TimeFrame, me: string | undefined, t: Words): Promise<Leaderboard> {
    const place = await places.at(x, y);
    const found = place?.[kind];
    if (!found) {
      const name = t(kind === 'city' ? 'Your city' : 'Your country');
      const status = place ? 'ready' : places.status(x, y);
      return emptyBoard(kind, frame.period, me, { id: null, name, kind, status });
    }
    return areaBoard(kind, found.id, frame, me);
  }

  /** Pixels per player inside a neighbourhood, drawn at or after `since`. */
  function hoodRows(hood: Hood, since: number): BoardRow[] {
    const nw = lngLatToCell(hood.west, hood.north, L);
    const se = lngLatToCell(hood.east, hood.south, L);
    return store.tally(nw.x, nw.y, se.x, se.y, since, (x, y) => {
      const [plng, plat] = gridToLngLat(x + 0.5, y + 0.5, L);
      return pointInRings(plng, plat, hood.rings);
    });
  }

  function hoodBoardOf(hood: Hood, { period, since, key }: TimeFrame, me: string | undefined): Leaderboard {
    const rows = cachedRows(`hood:${hood.id}|${key}`, () => hoodRows(hood, since));
    return {
      scope: 'hood', period, ...finishBoard(rows, me),
      area: { id: hood.id, name: hood.name, kind: hood.kind, bbox: [hood.west, hood.south, hood.east, hood.north] },
    };
  }

  /** Leaderboard for the neighbourhood containing cell (x, y), or a fixed radius around it. */
  async function hoodBoard(x: number, y: number, frame: TimeFrame, me: string | undefined, t: Words): Promise<Leaderboard> {
    const [lng, lat] = gridToLngLat(x + 0.5, y + 0.5, L);
    const hood = await hoods.at(lng, lat);
    if (hood) return hoodBoardOf(hood, frame, me);
    const r = opts.nearbyRadius;
    const rows = store.tally(x - r, y - r, x + r, y + r, frame.since);
    const km = Math.max(1, Math.round((cellSizeMeters(lat, L) * r) / 1000));
    const area = { id: null, name: t('Within ~{km} km', { km }), kind: 'radius', status: hoods.status(lng, lat) };
    return { scope: 'hood', period: frame.period, ...finishBoard(rows, me), area };
  }

  /** The board of a given area (picked on the map), or null if there is no such area. */
  function pickedBoard(scope: AreaScope, id: string, frame: TimeFrame, me: string | undefined): Leaderboard | null {
    if (scope === 'hood') {
      const hood = hoods.byId(id);
      return hood ? hoodBoardOf(hood, frame, me) : null;
    }
    if (scope === 'city') {
      const row = /^\d{1,12}$/.test(id) ? store.areaById(Number(id)) : undefined;
      return row?.kind === 'city' ? areaBoard('city', row.id, frame, me) : null;
    }
    if (!/^[a-z]{2}$/.test(id)) return null;
    const row = store.areaByKey(`country:${id}`);
    if (row) return areaBoard('country', row.id, frame, me);
    // Nobody has drawn there yet: an empty board, named from the country borders.
    const name = COUNTRY_NAMES.get(id);
    return name ? emptyBoard('country', frame.period, me, { id, name, kind: 'country' }) : null;
  }

  /**
   * GET /api/leaderboard?scope&period&zone&x&y|area — scope hood (alias nearby), city, country, world
   * (default) or friends (with a sign-in token); period day, week, month, year or all (default), by the
   * calendar in time zone `zone` (without it: the past 24 hours, 7 days, … — see timeFrame). The
   * others need the asking player's cell, or `area`: an area picked on the map. With a sign-in token, the board
   * includes your own place.
   */
  app.get('/api/leaderboard', async (req, res) => {
    const rawScope = req.query.scope === 'nearby' ? 'hood' : (req.query.scope ?? 'world');
    if (!BOARD_SCOPES.includes(rawScope as BoardScope)) return res.status(400).json({ error: 'Bad scope' });
    const scope = rawScope as BoardScope;
    const rawPeriod = req.query.period ?? 'all';
    if (!PERIODS.includes(rawPeriod as Period)) return res.status(400).json({ error: 'Bad period' });
    const frame = timeFrame(rawPeriod as Period, req.query.zone);
    const player = tokenOf(req) ? playerOf(req) : undefined;
    const me = player?.username;
    if (scope === 'world') return res.json(worldPeriodBoard(frame, me));
    if (scope === 'friends') return player ? res.json(friendsBoard(frame, player)) : unknown(res);
    if (typeof req.query.area === 'string') {
      const board = req.query.area.length <= 40 ? pickedBoard(scope, req.query.area, frame, me) : null;
      return board ? res.json(board) : res.status(404).json({ error: 'No such area' });
    }
    const x = Number(req.query.x);
    const y = Number(req.query.y);
    if (!isCellInt(x) || !isCellInt(y)) return res.status(400).json({ error: 'Bad location' });
    try {
      res.json(scope === 'hood' ? await hoodBoard(x, y, frame, me, say(req)) : await placeBoard(scope, x, y, frame, me, say(req)));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Could not load this leaderboard.' });
    }
  });

  // ---------- area borders on the map ----------
  /** Team totals are reused for a few seconds, like boards. */
  const teamCache = new Map<string, { at: number; value: unknown }>();
  function cached<T>(key: string, compute: () => T): T {
    const hit = teamCache.get(key);
    if (hit && Date.now() - hit.at < (opts.boardCacheMs ?? 10_000)) return hit.value as T;
    const value = compute();
    teamCache.delete(key);
    teamCache.set(key, { at: Date.now(), value });
    if (teamCache.size > 2000) teamCache.delete(teamCache.keys().next().value!);
    return value;
  }
  const teamsOf = (rows: BoardRow[]) => {
    const t = noTeams();
    for (const r of rows) t[r.team] += r.value;
    return t;
  };
  const outlines = new Map<string, GeoJSON.MultiPolygon>();
  const outlineOf = (h: Hood) => {
    let o = outlines.get(h.id);
    if (!o) {
      o = hoodOutline(h.rings);
      outlines.set(h.id, o);
      if (outlines.size > 3000) outlines.delete(outlines.keys().next().value!);
    }
    return o;
  };

  /**
   * GET /api/areas?scope&period&zone&w&s&e&n&have — the neighbourhoods or cities in a map view
   * (lng/lat bounds), with their outlines (except those listed in `have`), and the pixels each
   * team holds in each area (countries too), in a time frame as for the leaderboards. Also starts
   * lookups for the view.
   */
  app.get('/api/areas', (req, res) => {
    const scope = req.query.scope;
    const period = req.query.period ?? 'all';
    const [w, s, e, n] = ['w', 's', 'e', 'n'].map((k) => Number(req.query[k]));
    if (!['hood', 'city', 'country'].includes(scope as string) || !PERIODS.includes(period as Period)) {
      return res.status(400).json({ error: 'Bad request' });
    }
    if (![w, s, e, n].every(Number.isFinite) || w >= e || s >= n) return res.status(400).json({ error: 'Bad view' });
    const west = Math.max(-180, w), east = Math.min(180, e), south = Math.max(-85.06, s), north = Math.min(85.06, n);
    const have = new Set(String(req.query.have ?? '').split(',').filter(Boolean).slice(0, 1000));
    const { since, key } = timeFrame(period as Period, req.query.zone);
    const out: AreaMap = { scope: scope as AreaScope, period: period as Period, areas: [], scores: {} };
    if (scope === 'country') {
      const teams = cached(`${key}|countries`, () => store.teamsByArea('country', since));
      for (const [key, t] of teams) out.scores[countryCode(key)] = t;
      return res.json(out);
    }
    if (scope === 'hood') {
      if (east - west > HOOD_VIEW_MAX || north - south > HOOD_VIEW_MAX) return res.json({ ...out, zoomIn: true });
      const lookups = hoods.prefetch(west, south, east, north);
      if (lookups.pending) out.pending = true;
      if (lookups.failed) out.failed = true;
      for (const h of hoods.inView(west, south, east, north)) {
        out.areas.push({
          id: h.id, name: h.name, kind: h.kind, bbox: [h.west, h.south, h.east, h.north],
          ...(!have.has(h.id) && { geometry: outlineOf(h) }),
        });
        out.scores[h.id] = cached(`${key}|hood:${h.id}`, () => teamsOf(hoodRows(h, since)));
      }
      return res.json(out);
    }
    if (east - west > CITY_VIEW_MAX || north - south > CITY_VIEW_MAX) return res.json({ ...out, zoomIn: true });
    if (east - west <= CITY_SAMPLE_MAX && north - south <= CITY_SAMPLE_MAX) places.sampleView(west, south, east, north);
    out.pending = places.pending > 0;
    const teams = cached(`${key}|cities`, () => store.teamsByArea('city', since));
    for (const c of store.shapesIn(west, south, east, north)) {
      const id = String(c.id);
      out.areas.push({
        id, name: c.name, kind: 'city', bbox: [c.west!, c.south!, c.east!, c.north!],
        ...(!have.has(id) && { geometry: JSON.parse(c.geometry!) }),
      });
      const t = teams.get(id);
      if (t) out.scores[id] = t;
    }
    res.json(out);
  });

  /** Drawn pixels of one chunk (CHUNK_SIZE² cells): which team holds each, as runs (see ChunkRuns). */
  app.get('/api/chunks/:cx/:cy', (req, res) => {
    const cx = Number(req.params.cx);
    const cy = Number(req.params.cy);
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= maxChunk || cy >= maxChunk) {
      return res.status(400).json({ error: 'Bad chunk' });
    }
    res.json({ cx, cy, runs: store.chunkRuns(cx, cy) } satisfies ChunkRuns);
  });

  /**
   * History of a rectangle for time-lapse replay. The app says how many pixels a side its squares are to
   * be (`step`: a power of two, more the further out its map is), and gets all of it: see lapse.ts. Without
   * that, as from versions before 1.6, a small one only: its most recent EDIT_REPLAY_LIMIT changes. Either
   * way the times are only the hour: see toHours.
   */
  const lapses = new TimeLapses(store, EDIT_REPLAY_LIMIT, () => closing);
  app.get('/api/edits', async (req, res) => {
    const [x0, y0, x1, y1] = ['x0', 'y0', 'x1', 'y1'].map((k) => Number(req.query[k]));
    if (![x0, y0, x1, y1].every(isCellInt) || x1 < x0 || y1 < y0) {
      return res.status(400).json({ error: 'Bad area' });
    }
    if (req.query.step !== undefined) {
      const side = Math.max(x1 - x0, y1 - y0) + 1;
      const least = Math.min(Number(req.query.step), 2 ** L);
      let step = 1;
      while (step < least || side / step > MAX_REPLAY_SQUARES) step *= 2;
      if (step === 1) {
        const edits = store.edits(x0, y0, x1, y1, EDIT_REPLAY_LIMIT);
        if (edits.length < EDIT_REPLAY_LIMIT) return res.json({ edits: toHours(edits), step } satisfies History);
        step = 2;
      }
      return res.json((await lapses.of({ x0, y0, x1, y1, step })) satisfies History);
    }
    if (x1 - x0 > MAX_REPLAY_CELLS || y1 - y0 > MAX_REPLAY_CELLS) {
      return res.status(400).json({ error: say(req)('Zoom in further to replay this area.') });
    }
    const edits = store.edits(x0, y0, x1, y1, EDIT_REPLAY_LIMIT);
    res.json({ edits: toHours(edits), truncated: edits.length >= EDIT_REPLAY_LIMIT });
  });

  /**
   * Heat map data: drawn pixels counted per block of cells at `level` (blocks are 2^(L-level)
   * cells wide) inside a rectangle of cells, each placed at the average position of its pixels.
   * Cached until the map changes.
   */
  const heatCache = new Map<string, { version: number; body: string }>();
  app.get('/api/heat', (req, res) => {
    const level = Number(req.query.level);
    const [x0, y0, x1, y1] = ['x0', 'y0', 'x1', 'y1'].map((k) => Number(req.query[k]));
    if (!Number.isInteger(level) || level < 2 || level > L - 2) {
      return res.status(400).json({ error: 'Bad heat request' });
    }
    if (![x0, y0, x1, y1].every(isCellInt) || x1 < x0 || y1 < y0) return res.status(400).json({ error: 'Bad area' });
    const key = `${level}:${x0}:${y0}:${x1}:${y1}`;
    let hit = heatCache.get(key);
    if (!hit || hit.version !== tiles.version) {
      const cells = store.density(L - level, x0, y0, x1, y1, HEAT_LIMIT);
      hit = { version: tiles.version, body: JSON.stringify({ level, cells }) };
      heatCache.delete(key);
      heatCache.set(key, hit);
      if (heatCache.size > 500) heatCache.delete(heatCache.keys().next().value!);
    }
    res.type('json').send(hit.body);
  });

  app.get('/tiles/:z/:x/:y.png', (req, res) => {
    const png = tiles.render(Number(req.params.z), Number(req.params.x), Number(req.params.y));
    if (!png) return res.status(404).end();
    res.set('Content-Type', 'image/png');
    // The game's map asks for a new version (?v=) whenever pixels changed, so a tile is good until
    // then. (Told a few seconds, the map keeps fetching it again, and one with a loop filled in can
    // show before the loop has finished flooding in.)
    res.set('Cache-Control', `public, max-age=${req.query.v ? 3600 : 5}`);
    res.send(png);
  });

  // ---------- the website ----------
  /** Sends a page, always as it is now (and in the language asked for: see pageWords). */
  const sendPage = (res: Response, html: string) =>
    void res.set('Cache-Control', 'no-cache').vary('Accept-Language').type('html').send(html);
  /** What the pages say about themselves (see pageHead): on whose address, where to get the app, and in which language. */
  const siteOf = (req: Request): Site => ({ site: siteUrl(req), appStoreUrl: opts.appStoreUrl, ...pageWords(req) });
  // Its icons, and the pictures links to it show.
  app.use(express.static(SITE_FILES, { index: false, redirect: false, maxAge: '1d' }));
  // The privacy policy and terms of use (linked from the sign-up screen and the settings).
  app.get('/privacy', (req, res) => sendPage(res, privacyPage({ ...siteOf(req), contact: opts.contactEmail, alerts: !!push, ownerMail: !!ownerMail, news: !!newsMail })));
  app.get('/terms', (req, res) => sendPage(res, termsPage({ ...siteOf(req), contact: opts.contactEmail })));
  // Help, and how to reach whoever runs the game: the app's Support URL in the App Store.
  app.get('/support', (req, res) => sendPage(res, supportPage({ ...siteOf(req), contact: opts.contactEmail, email: emailOn })));
  // From an email with news: a page to stop those. (A mail app's own Unsubscribe button sends what the
  // page's does, without opening it.)
  app.get(`${STOP_PATH}/:token`, (req, res) => {
    const stopped = store.newsStopped(String(req.params.token));
    sendPage(res.status(stopped === null ? 404 : 200), stopNewsPage({ ...siteOf(req), contact: opts.contactEmail }, stopped));
  });
  app.post(`${STOP_PATH}/:token`, (req, res) => {
    const again = req.query.again !== undefined;
    const found = store.stopNews(String(req.params.token), !again);
    sendPage(res.status(found ? 200 : 404), stopNewsPage({ ...siteOf(req), contact: opts.contactEmail }, found ? !again : null, again));
  });
  // A player's own page to invite friends with. (With the name in the link, if they have changed theirs
  // since and nobody else has it: it's who their friend knows, and it works when signing up.)
  app.get('/join/:username', (req, res) => {
    const by = store.playerByAnyName(String(req.params.username));
    if (!by) return sendPage(res.status(404), noInvitePage(siteOf(req)));
    const from = { ...store.statsById(by.player.id), username: by.name };
    sendPage(res, invitePage({ ...siteOf(req), from, teams: store.worldLeaderboard(1).teams }));
  });
  // Tells iPhones which links open the app (its App.entitlements names this website).
  if (opts.appleTeamId) {
    const applinks = { details: [{ appIDs: [`${opts.appleTeamId}.${APP_BUNDLE_ID}`], components: [{ '/': '/join/*' }] }] };
    app.get('/.well-known/apple-app-site-association', (_req, res) => void res.set('Cache-Control', 'public, max-age=3600').json({ applinks }));
  }
  // A code to scan with a phone, for the app's App Store page (for those who see the map on a computer).
  const appCode = opts.appStoreUrl && qrSvg(everyStore(opts.appStoreUrl));
  if (appCode) app.get('/get-the-app.svg', (_req, res) => void res.set('Cache-Control', 'public, max-age=86400').type('svg').send(appCode));

  /** The built game's page. Read for each visit, so a build made while the server runs is picked up. */
  const dir = opts.staticDir && resolve(opts.staticDir);
  const builtPage = (): string | null => {
    const index = dir && resolve(dir, 'index.html');
    return index && existsSync(index) ? readFileSync(index, 'utf8') : null;
  };
  if (dir) app.use('/assets', express.static(resolve(dir, 'assets'), { immutable: true, maxAge: '30d' }));
  if (dir && !opts.viewOnly) {
    // The game, to play in a web browser.
    app.use(express.static(dir, { index: false, maxAge: 0 }));
    app.get(/^\/(?!api\/|tiles\/|socket\.io\/).*/, (_req, res) => {
      const html = builtPage();
      if (!html) return res.status(503).type('text').send('Paper.irl has not been built yet. Run: npm run build');
      sendPage(res, html);
    });
  } else {
    // The live map to look at (or without it, a page that says it's an iPhone app); and here the links
    // to set a new password or confirm an email have pages of their own.
    app.get('/', (req, res) => {
      const site = siteOf(req);
      if (req.query.reset) return sendPage(res, resetPage(site));
      if (req.query.confirm) return sendPage(res, confirmPage(site));
      const html = builtPage();
      sendPage(res, html ? viewPage(html, site) : homePage(site));
    });
    app.get(/^\/(?!api\/|assets\/|tiles\/|socket\.io\/).*/, (req, res) => sendPage(res.status(404), nothingHerePage(siteOf(req))));
  }

  // ---------- Real-time ----------
  // Pushes are coalesced (a network optimisation, not a gameplay limit: drawing applies immediately).
  let lbTimer: NodeJS.Timeout | null = null;
  let lbSent = 0;
  const scheduleLeaderboard = () => {
    lbTimer ??= setTimeout(
      () => {
        lbTimer = null;
        lbSent = Date.now();
        io.emit('leaderboard', worldBoard());
      },
      Math.min(BOARD_PUSH_MS, Math.max(500, lbSent + BOARD_PUSH_MS - Date.now())),
    );
  };
  let overviewTimer: NodeJS.Timeout | null = null;
  const scheduleOverview = () => {
    overviewTimer ??= setTimeout(() => {
      overviewTimer = null;
      io.emit('overview', { version: tiles.version });
    }, 3000);
  };

  /** Pixels changed color: tells the maps that show them (as runs, to whoever watches each chunk), and the tiles. */
  const showPixels = (changed: Pick<Painted, 'pixel'>[]) => {
    const rooms = new Map<string, { cx: number; cy: number; pixels: { i: number; team: number }[] | null }>();
    for (const { pixel } of changed) {
      const { cx, cy } = chunkOf(pixel);
      const room = `c:${chunkKey(cx, cy)}`;
      let r = rooms.get(room);
      if (!r) {
        // Pixels are only gathered for chunks somebody is watching.
        r = { cx, cy, pixels: io.sockets.adapter.rooms.get(room)?.size ? [] : null };
        rooms.set(room, r);
        tiles.invalidate(pixel.x, pixel.y); // a chunk lies in one tile at every zoom, so once per chunk
      }
      r.pixels?.push({ i: (pixel.y - cy * CHUNK_SIZE) * CHUNK_SIZE + pixel.x - cx * CHUNK_SIZE, team: TEAM_CODE[pixel.team] });
    }
    for (const [room, { cx, cy, pixels }] of rooms) {
      if (pixels) io.to(room).emit('runs', { cx, cy, runs: runsOf(pixels) } satisfies ChunkRuns);
    }
  };
  /**
   * After pixels changed hands: the maps, the boards, and the counters of the players who lost pixels
   * (other than `actorId`, who drew them). `loop`: which of them are inside one that was closed.
   */
  const announce = (painted: Painted[], actorId: number, loop?: LoopCells) => {
    showPixels(painted);
    scheduleLeaderboard();
    scheduleOverview();
    if (painted.length) landAlerts?.taken(painted, painted[0].pixel.team, actorId, loop);
    for (const id of new Set(painted.map((p) => p.prevOwnerId))) {
      if (id !== null && id !== actorId) io.to(`p:${id}`).emit('me', ownStats(id));
    }
  };
  /** An account was deleted: its big loops stop filling in, and its pixels come off the map. */
  const deleteAccount = (id: number) => {
    for (let k = fills.length - 1; k >= 0; k--) {
      const job = fills[k];
      if (job.playerId !== id) continue;
      fills.splice(k, 1);
      const rooms = fillRooms(job.spans);
      if (rooms.length) io.to(rooms).emit('fillDone', { id: job.id }); // (no rooms would mean everyone)
    }
    const connections = store.appleTokens(id);
    const erased = store.deletePlayer(id);
    zones.delete(id);
    trips.delete(id);
    finished.delete(id);
    phones.delete(id);
    for (const c of connections) endAppleAccess(c.clientId, c.token);
    disconnectSessions(id);
    // Whoever watches those chunks sees them go.
    const byChunk = new Map<string, { cx: number; cy: number; at: number[] }>();
    for (const c of erased) {
      const { cx, cy } = chunkOf(c);
      const key = chunkKey(cx, cy);
      let e = byChunk.get(key);
      if (!e) {
        byChunk.set(key, (e = { cx, cy, at: [] }));
        tiles.invalidate(c.x, c.y);
      }
      e.at.push((c.y - cy * CHUNK_SIZE) * CHUNK_SIZE + c.x - cx * CHUNK_SIZE);
    }
    for (const [key, { cx, cy, at }] of byChunk) {
      io.to(`c:${key}`).emit('runs', { cx, cy, runs: [], cleared: spansOf(at) } satisfies ChunkRuns);
    }
    boardCache.clear();
    teamCache.clear();
    scheduleLeaderboard();
    scheduleOverview();
    console.log(`[account] an account was deleted (${erased.length} pixels came off the map)`);
  };

  // ---- loops flooding in on the map ----
  // (From the time it is: past every id from before the server last started.)
  let fillSeq = Date.now();
  /** The chunk rooms someone is in that a loop's fill reaches (spans in order of rows). */
  const fillRooms = (spans: Span[]) => {
    const rooms: string[] = [];
    if (!spans.length) return rooms;
    const top = spans[0][0], bottom = spans[spans.length - 1][0];
    let left = Infinity, right = -Infinity;
    for (const [, x0, x1] of spans) {
      if (x0 < left) left = x0;
      if (x1 > right) right = x1;
    }
    for (const [room, members] of io.sockets.adapter.rooms) {
      if (!room.startsWith('c:') || !members.size) continue;
      const [cx, cy] = room.slice(2).split(':').map(Number);
      const x0 = cx * CHUNK_SIZE, y0 = cy * CHUNK_SIZE, x1 = x0 + CHUNK_SIZE - 1, y1 = y0 + CHUNK_SIZE - 1;
      if (y1 < top || y0 > bottom || x1 < left || x0 > right) continue;
      // The first row in the chunk, then along: does any run cross it?
      let lo = 0, hi = spans.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (spans[mid][0] < y0) lo = mid + 1;
        else hi = mid;
      }
      for (let k = lo; k < spans.length && spans[k][0] <= y1; k++) {
        if (spans[k][2] >= x0 && spans[k][1] <= x1) {
          rooms.push(room);
          break;
        }
      }
    }
    return rooms;
  };
  /** Tells the map a loop was filled: whoever watches it, and the player who closed it. What it told them. */
  const sendFill = (playerId: number, team: Team, shape: FillShape) => {
    const first = shape.spans[0]?.[0] ?? 0;
    const rows = shape.spans.length ? shape.spans[shape.spans.length - 1][0] - first + 1 : 0;
    const step = Math.max(1, Math.ceil(rows / FILL_EVENT_ROWS));
    const spans: number[] = [];
    for (const [y, x0, x1] of shape.spans) if ((y - first) % step === 0) spans.push(y, x0, x1);
    const ev: FillEvent = { id: shape.id, team, at: [shape.at.x, shape.at.y], spans, step, count: shape.count, big: shape.big };
    const rooms = fillRooms(shape.spans);
    // (An empty list of rooms would mean everyone.)
    if (rooms.length) io.to(rooms).except(`p:${playerId}`).emit('fill', ev);
    const mine: FillEvent = { ...ev, mine: true, ...(shape.before && { before: shape.before }) };
    io.to(`p:${playerId}`).emit('fill', mine);
    return mine;
  };
  /** Keeps a loop with the trip that closed it, for a player whose app missed it (see GET /api/loops). */
  const keepLoop = (kept: KeptTrip, loop: FillEvent) => {
    const numbers = (l: FillEvent) => l.spans.length + (l.before?.runs.length ?? 0);
    kept.loops.push(loop);
    let all = kept.loops.reduce((n, l) => n + numbers(l), 0);
    while (all > LOOPS_KEPT && kept.loops.length > 1) all -= numbers(kept.loops.shift()!);
  };

  // ---- big loops, filled in the background ----
  // A batch at a time, taking turns between loops, so the game stays quick for everyone however
  // big a loop is. The player gets 'loopFilled' when theirs is done.
  const fills: FillJob[] = [];
  let fillTimer: NodeJS.Immediate | null = null;
  const fillTurn = () => {
    fillTimer = null;
    const job = fills.shift();
    if (!job) return;
    try {
      if (!fillBatch(job)) fills.push(job);
    } catch (e) {
      // (That loop is dropped; the others carry on.)
      console.error(`[fill] a big loop could not be filled in: ${(e as Error)?.stack ?? e}`);
      try {
        io.to([...fillRooms(job.spans), `p:${job.playerId}`]).emit('fillDone', { id: job.id });
      } catch {}
    }
    if (fills.length && !closing) fillTimer = setImmediate(fillTurn);
  };
  /** Fills the next batch of a big loop: whether the loop is done. */
  const fillBatch = (job: FillJob) => {
    const cells: Cell[] = [];
    while (cells.length < FILL_BATCH && job.span < job.spans.length) {
      const [y, , x1] = job.spans[job.span];
      while (job.x <= x1 && cells.length < FILL_BATCH) cells.push({ x: job.x++, y });
      if (job.x > x1) {
        job.span++;
        job.x = job.spans[job.span]?.[1] ?? 0;
      }
    }
    // (The whole loop goes into the history in one piece when it is done.)
    const painted = store.paintCells(cells, job.team, job.playerId, { history: false });
    job.filled += painted.length;
    recordDrawing(job.playerId, job.team, painted, 0, 0);
    if (painted.length) announce(painted, job.playerId, { from: 0, id: job.id });
    const done = job.span >= job.spans.length;
    if (done && job.filled) {
      store.recordProgress(job.playerId, { loops: 1 });
      store.recordFill(job.playerId, job.team, job.spans, job.closedAt);
    }
    if (done || Date.now() - job.lastUpdate > 2000) {
      job.lastUpdate = Date.now();
      io.to(`p:${job.playerId}`).emit('me', ownStats(job.playerId));
    }
    if (done) {
      io.to(`p:${job.playerId}`).emit('loopFilled', { filled: job.filled });
      io.to([...fillRooms(job.spans), `p:${job.playerId}`]).emit('fillDone', { id: job.id });
    }
    return done;
  };
  const fillLater = (playerId: number, team: Team, spans: Span[], id: number) => {
    if (!spans.length) return;
    fills.push({
      playerId,
      team,
      spans,
      span: 0,
      x: spans[0][1],
      filled: 0,
      lastUpdate: Date.now(),
      closedAt: Date.now(),
      rows: spanIndex(spans),
      id,
    });
    fillTimer ??= setImmediate(fillTurn);
  };

  // ---- closing loops ----
  /**
   * Which cells are a team's during one move: the map, the pixels this move has colored so far
   * (not saved yet), and big loops still filling in.
   */
  const teamView = (team: Team) => {
    const code = TEAM_CODE[team];
    const read = store.teamReader();
    const added = new Set<number>();
    const waiting = fills.filter((j) => j.team === team).map((j) => j.rows);
    const isTeam = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= n || y >= n) return false;
      if (added.has(x * n + y)) return true;
      for (const rows of waiting) if (inSpans(rows, x, y)) return true;
      return read(x, y) === code;
    };
    return { isTeam, added, waiting };
  };
  type TeamView = ReturnType<typeof teamView>;

  /**
   * Cell `c` has just turned the team's color: fills in whatever it cuts off from the rest of the
   * map (at once if small, otherwise in the background). Whether it closed anything.
   */
  const closeLoops = (c: Cell, view: TeamView, out: Loops) => {
    const holes = holesAt(c.x, c.y, view.isTeam);
    for (const hole of holes) fillHole({ ...hole, at: c }, view, out);
    return holes.length > 0;
  };
  /** The ground a loop surrounds, closed by the cell `at`, is to be filled in. */
  const fillHole = ({ spans, size, at }: { spans: Span[]; size: number; at: Cell }, view: TeamView, out: Loops) => {
    out.count++;
    const id = ++fillSeq;
    // Big loops, and anything past FILL_NOW pixels in all for this move, fill in the background.
    if (size > FILL_NOW || out.inside.length + size > FILL_NOW) {
      out.later.push({ spans, id });
      out.shapes.push({ id, spans, at, count: size, big: true, before: lookBefore(store, spans) });
      view.waiting.push(spanIndex(spans));
      return;
    }
    // (The runs include any of the team's pixels inside: those stay as they are.)
    let count = 0;
    for (const [y, x0, x1] of spans) {
      for (let x = x0; x <= x1; x++) {
        if (view.isTeam(x, y)) continue;
        out.inside.push({ x, y });
        view.added.add(x * n + y);
        count++;
      }
    }
    if (count) out.shapes.push({ id, spans, at, count, big: false, before: lookBefore(store, spans) });
  };

  /** Whether a cell is on the map's grid at all. */
  const onGrid = (c: Cell) => isCellInt(c.x) && isCellInt(c.y);
  /**
   * Fills in what the small loops a move closed surround: the pixels that changed. (It goes into the
   * history whole, as a fill: the time-lapse floods it in.)
   */
  const fillSmall = (player: Player, loops: Loops): Painted[] => {
    if (!loops.inside.length) return [];
    const inside = store.paintCells(loops.inside.filter(onGrid), player.team, player.id, { history: false });
    const at = Date.now();
    for (const shape of loops.shapes) if (!shape.big) store.recordFill(player.id, player.team, shape.spans, at);
    return inside;
  };
  /** For `announce`: what small loops filled in, from this pixel on. (Those one move closes fill in together: as one.) */
  const smallLoops = ({ shapes }: Loops, from: number): LoopCells | undefined => {
    const small = shapes.find((s) => !s.big);
    return small && { from, id: small.id };
  };
  /**
   * An account nobody can log in to (see Store.unsaved) turns out to be a player's who has another:
   * what it drew becomes that one's, in its team's color, and it is gone. That color may close loops with
   * what the team had there: they fill in, as always.
   */
  const moveInto = (from: Player, into: Player) => {
    for (const { id } of [from, into]) recall(id);
    const pixels = store.mergePlayer(from.id, into);
    for (const job of fills) if (job.playerId === from.id) Object.assign(job, { playerId: into.id, team: into.team });
    const last = trips.get(from.id) ?? finished.get(from.id);
    if (last) {
      const moved = { ...last, at: clock(), loops: last.loops.map((l) => ({ ...l, team: into.team })), saved: 0 };
      finished.set(into.id, moved); // (still there to share)
      if (!moved.shape.empty) saveTrip(into.id, true, moved);
    }
    for (const kept of [trips, finished, phones, zones]) kept.delete(from.id);
    showPixels(pixels.map(({ x, y }) => ({ pixel: { x, y, team: into.team, t: Date.now() } })));
    const loops: Loops = { inside: [], later: [], count: 0, shapes: [] };
    const view = teamView(into.team);
    for (const hole of holesAlong(pixels, view.isTeam)) fillHole(hole, view, loops);
    const inside = fillSmall(into, loops);
    recordDrawing(into.id, into.team, inside, 0, inside.length ? loops.count - loops.later.length : 0);
    for (const shape of loops.shapes) sendFill(into.id, into.team, shape);
    announce(inside, into.id, smallLoops(loops, 0));
    for (const { spans, id } of loops.later) fillLater(into.id, into.team, spans, id);
    boardCache.clear();
    teamCache.clear();
    io.to(`p:${into.id}`).emit('me', ownStats(into.id));
    // (Last, so the phone still gets the new colors: its map stays as it is when it connects as the other account.)
    disconnectSessions(from.id);
    console.log(`[account] what a player drew before logging in moved to their account (${pixels.length} pixels changed color)`);
  };

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    // No token: a visitor without an account, who may watch the map but not draw.
    if (token === undefined || token === null || token === '') {
      socket.data.player = null;
      return next();
    }
    const player = typeof token === 'string' ? store.playerByToken(token) : undefined;
    if (!player) return next(new Error('unauthorized'));
    const zone = socket.handshake.auth?.zone;
    if (isZone(zone)) zones.set(player.id, zone);
    const lang = socket.handshake.auth?.lang;
    if (isLang(lang)) store.speaks(player.id, token, lang);
    socket.data.player = player;
    socket.data.tokenHash = hashToken(token);
    socket.data.perks = perksFor(player);
    next();
  });

  /**
   * A handler for messages from a device that can't take the server down: an error in it is
   * logged, and the device told (otherwise it would go uncaught, and stop the server).
   */
  const guard =
    <M, R>(what: string, failed: R, handle: (msg: M, ack?: (r: R) => void) => void) =>
    (msg: M, ack?: (r: R) => void) => {
      try {
        handle(msg, ack);
      } catch (e) {
        console.error(`[${what}] ${(e as Error)?.stack ?? e}`);
        if (typeof ack === 'function') ack(failed);
      }
    };
  const SERVER_ERROR = 'Something went wrong on the server. Try again.' satisfies PlainKey;

  /**
   * Drawing for one of a player's devices: where it last was, whether drawing is on, and the trail
   * it is drawing. Each live connection has one, and so does the iPhone app sending a walk itself
   * while the phone is locked (see TRIP_UPLOAD_PATH). While drawing a trip, the trail is the trip's,
   * kept in `trips` and shared by all of them: the line goes on from the trip's last point whichever
   * device sends the next fix, and a fix taken before that point isn't drawn again. (`t`: what it says
   * is in the device's language.)
   */
  const drawerFor = (player: Player, perks: ReturnType<typeof perksFor>, t: Words) => {
    /** Where this device last was (never sent to other players). */
    let location: PlayerLocation | null = null;
    /**
     * Drawing is on for this device; `trail` is the last point drawn from (null: a new stretch starts),
     * when it isn't drawing a trip (a trip's is the trip's: see tripOf).
     */
    let drawing = false;
    let trail: PlayerLocation | null = null;
    /** The trip this device is drawing, if it is drawing one (and it hasn't been taken over since: tripOf). */
    let mine: KeptTrip | null = null;
    const tripOf = () => (trips.get(player.id) === mine ? mine : null);
    /** When drawing last looked for surrounded ground beside it however long its edge is (see LOOK_STEPS). */
    let lookedFar = -Infinity;

    // Drawing on or off. A page drawing a trip says which (`trip`, its own id for it): turned on again
    // for the same trip, on this connection or a later one, the trip goes on where it got to.
    const draw = (msg: { on?: unknown; trip?: unknown }): DrawStatus => {
      drawing = msg?.on === true;
      trail = null;
      const trip = typeof msg?.trip === 'number' && Number.isFinite(msg.trip) && msg.trip > 0 ? msg.trip : 0;
      recall(player.id);
      const kept = trips.get(player.id);
      const now = clock();
      if (drawing && trip && kept?.trip === trip && now - kept.at <= LATE_FIX_MAX_MS) {
        mine = kept;
        kept.at = now;
      } else {
        // (Off: the trip is over. On without a trip: drawing in fixes from one that is, by an older
        // version of the app.)
        if (kept && (kept === mine || (drawing && trip))) finish(player.id, kept);
        mine = null;
        if (drawing && trip) {
          // (Back on for the trip that has just ended, with fixes from it that came late: the same drawing.)
          const before = finished.get(player.id);
          const { shape, meters, loops, saved } = before?.trip === trip ? before : { shape: new DrawingShape(), meters: 0, loops: [], saved: 0 };
          trips.set(player.id, (mine = { trip, last: null, at: now, shape, meters, loops, saved }));
        }
      }
      return { ok: true, drawing };
    };

    /**
     * The trail moves on to pixel `c` (next to the last one), which turns the team's color. If that
     * closes a ring of the team's pixels (this trail, earlier ones, teammates' or filled land: touching,
     * corner to corner too), what it surrounds is filled in. (Only a ring that is really closed: getting
     * close to the trail isn't enough, or places nobody walked round would fill in.)
     */
    const stepOnto = (c: Cell, view: TeamView, out: Loops) => {
      if (!isCellInt(c.x) || !isCellInt(c.y)) return;
      if (view.isTeam(c.x, c.y)) return; // already the team's: nothing new can be surrounded
      view.added.add(c.x * n + c.y);
      closeLoops(c, view, out);
    };

    /**
     * Drawing: the pixels on the straight line from the last point to this one turn the player's
     * team's color, at any speed (on foot, by bike, in a car or on a train), and so does anything
     * inside a loop they close. Fixes that are too imprecise are skipped; after a long gap a new
     * stretch starts where the player is, without a line across.
     */
    const drawTo = (here: PlayerLocation, accuracy: number): DrawnStep => {
      if (!here.simulated && accuracy > perks.drawAccuracy) {
        return { painted: 0, meters: 0, note: t('Waiting for a more precise location to draw (now ±{m} m).', { m: Math.round(accuracy) }) };
      }
      // (Drawing a trip, the line goes on from the trip's last point, whichever device sent it.)
      const kept = tripOf();
      if (kept) kept.at = clock();
      const prev = kept ? kept.last : trail;
      let walked = [here.cell];
      let meters = 0;
      let restart = !prev;
      if (prev) {
        const dist = haversine(prev.lat, prev.lng, here.lat, here.lng);
        const ms = here.at - prev.at;
        // (A move across the date line is a gap too: on the grid, its ends are a world apart.)
        if (ms <= DRAW_GAP_MS && dist <= DRAW_GAP_M && Math.abs(prev.cell.x - here.cell.x) < n / 2) {
          walked = lineCells(prev.cell, here.cell);
          meters = dist;
        } else {
          restart = true;
        }
      }
      if (kept) kept.last = here;
      else trail = here;
      const loops: Loops = { inside: [], later: [], count: 0, shapes: [] };
      const view = teamView(player.team);
      for (const c of walked) stepOnto(c, view, loops);
      // Ground the team's land surrounded already isn't cut off by these pixels. Others may have drawn in it
      // since, though, if they began inside: passing beside that, or onto it, fills it in too.
      const far = clock() - lookedFar >= LOOK_FAR_MS;
      if (far) lookedFar = clock();
      for (const hole of holesAlong(walked.filter(onGrid), view.isTeam, far ? undefined : LOOK_STEPS)) fillHole(hole, view, loops);
      const painted = store.paintCells(walked.filter(onGrid), player.team, player.id);
      if (kept) {
        kept.shape.addTrail(walked.filter(onGrid));
        for (const { spans } of loops.shapes) kept.shape.addInside(spans);
        kept.meters += Math.round(meters);
        saveSoon(player.id);
      }
      const inside = fillSmall(player, loops);
      const filled = inside.length;
      for (const p of inside) painted.push(p);
      // Loops count toward achievements when they took something (not walks round your own land);
      // big ones when they are done.
      const small = loops.count - loops.later.length;
      // A day counts once they drew something, or moved along drawing over their own team's land.
      const day = painted.length || walked.length > 1 ? dayFor(player.id, here) : undefined;
      recordDrawing(player.id, player.team, painted, meters, filled ? small : 0, day);
      // The map hears about each loop's fill first, so it can flood the new pixels in.
      for (const shape of loops.shapes) {
        const loop = sendFill(player.id, player.team, shape);
        if (kept) keepLoop(kept, loop);
      }
      if (painted.length) announce(painted, player.id, smallLoops(loops, painted.length - filled));
      io.to(`p:${player.id}`).emit('me', ownStats(player.id));
      let filling = 0;
      for (const { spans, id } of loops.later) {
        for (const [, x0, x1] of spans) filling += x1 - x0 + 1;
        fillLater(player.id, player.team, spans, id);
      }
      return {
        painted: painted.length,
        meters: Math.round(meters),
        ...(loops.count && { loops: loops.count, filled }),
        ...(filling && { filling, bigLoops: loops.later.length }),
        path: walked.filter(onGrid).flatMap((c) => [c.x, c.y]),
        ...(restart && { restart: true }),
      };
    };

    const locate = (loc: LocationPayload): LocationStatus => {
      const lat = Number(loc?.lat);
      const lng = Number(loc?.lng);
      const accuracy = Number(loc?.accuracy);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85.05 || Math.abs(lng) > 180) {
        return { ok: false, reason: t('Invalid location.') };
      }
      // A fix held back while the connection was down is timed by when it was taken. (The device's
      // own clock only measures how late it is, so the two clocks needn't agree.)
      const age = loc?.age === undefined ? 0 : Number(loc.age);
      if (!Number.isFinite(age) || age < 0) return { ok: false, reason: t('Invalid location.') };
      if (age > LATE_FIX_MAX_MS + 60_000) return { ok: false, reason: t('Location too old.') };
      const at = clock() - age;
      // Taken before the last fix this connection had (a held-back one that came too late): it is
      // where the player was, not where they are, and the trail has already moved on.
      if (location && at < location.at) return { ok: true, x: location.cell.x, y: location.cell.y };
      // The same for a trip being drawn: taken before its last point, sent by another device (the
      // iPhone app while the phone was locked, say), it was drawn past already.
      const kept = drawing ? tripOf() : null;
      if (kept?.last && at < kept.last.at) return { ok: true, x: kept.last.cell.x, y: kept.last.cell.y };
      const simulated = loc?.simulated === true;
      // (A refused fix leaves the last good one in place: the next is checked against it.)
      if (simulated && !perks.simulate) return { ok: false, reason: t('Simulated locations are disabled.') };
      if (!simulated) {
        if (!Number.isFinite(accuracy) || accuracy > perks.maxAccuracy) {
          return { ok: false, reason: t('Location too imprecise (±{m} m).', { m: Math.round(accuracy) }) };
        }
        const prev = location;
        if (prev && !prev.simulated) {
          const dt = Math.max(1, (at - prev.at) / 1000);
          const dist = haversine(prev.lat, prev.lng, lat, lng);
          // Allow jitter within the reported accuracy but reject implausible teleports.
          if (dist / dt > opts.maxSpeedMps && dist > 250 + accuracy) {
            return { ok: false, reason: t('Location jump rejected.') };
          }
        }
      }
      const cell = lngLatToCell(lng, lat, L);
      location = { lat, lng, cell, at, simulated };
      // Look up the city and country here before the player draws (once per ~1 km tile), and the
      // neighbourhoods around them before they open the map (once per ~30 km area).
      void places.ensure(cell.x, cell.y);
      hoods.warmAround(lng, lat);
      const drawn = drawing ? drawTo(location, accuracy) : undefined;
      return { ok: true, x: cell.x, y: cell.y, ...(drawn && { drawn }) };
    };

    return { draw, locate };
  };
  type Drawer = ReturnType<typeof drawerFor>;

  // ---- the walk the iPhone app sends while the phone is locked ----
  /**
   * The page is paused while the phone is locked, so the iPhone app sends the walk it records itself,
   * as it goes (TRIP_UPLOAD_PATH), and it is drawn at once, on the trip's trail, as if the page had
   * sent it: other players see it as it happens. Each player's app has a drawer here for the trip it
   * says. A trip the player has moved on from since isn't drawn (the app is told it is over); with no
   * trip kept (the server restarted), the app's carries on. The answer says what each fix drew, for
   * the page to count when it is back.
   */
  const phones = new Map<number, { trip: number; team: Team; drawer: Drawer; at: number }>();
  /** (An upload every 10 seconds or so is usual; a backlog after a dead zone comes a few at a time.) */
  const tripUploads = new Throttle(120, 60_000);
  app.post(TRIP_UPLOAD_PATH, express.json({ limit: '256kb' }), (req, res) => {
    const reply = (status: number, r: TripUploadReply) => res.status(status).json(r);
    const player = playerOf(req);
    if (!player) return reply(401, { ok: false, error: 'Unknown player' });
    const trip: unknown = req.body?.trip;
    const fixes: unknown = req.body?.fixes;
    if (typeof trip !== 'number' || !Number.isFinite(trip) || trip <= 0 || !Array.isArray(fixes) || fixes.length > TRIP_UPLOAD_MAX) {
      return reply(400, { ok: false, error: 'Bad upload.' });
    }
    const now = clock();
    const key = String(player.id);
    const wait = tripUploads.retryAfter(key, now);
    if (wait) {
      res.set('Retry-After', String(Math.ceil(wait / 1000)));
      return reply(429, { ok: false, error: 'Too many uploads.' });
    }
    tripUploads.record(key, now);
    recall(player.id);
    const kept = trips.get(player.id);
    if (kept && kept.trip !== trip && now - kept.at <= LATE_FIX_MAX_MS) return reply(409, { ok: false, error: 'That trip is over.' });
    let phone = phones.get(player.id);
    if (!phone || phone.trip !== trip || phone.team !== player.team) {
      phone = { trip, team: player.team, drawer: drawerFor(player, perksFor(player), WORDS.en), at: now };
      phones.set(player.id, phone);
    }
    phone.at = now;
    phone.drawer.draw({ on: true, trip });
    const drawn: DrawnStep[] = [];
    try {
      for (const f of fixes) {
        const r = phone.drawer.locate(f as LocationPayload);
        // (A fix too imprecise to draw with isn't news to a page that is away.)
        if (r.ok && r.drawn && !r.drawn.note) drawn.push(r.drawn);
      }
    } catch (e) {
      console.error(`[trip] ${(e as Error)?.stack ?? e}`);
      return reply(500, { ok: false, error: SERVER_ERROR });
    }
    reply(200, { ok: true, drawn });
  });

  io.on('connection', (socket: Socket) => {
    socket.emit('leaderboard', worldBoard());

    socket.on('subscribe', guard('subscribe', undefined, (msg: { keys?: unknown }) => {
      const keys = msg?.keys;
      if (!Array.isArray(keys)) return;
      const wanted = new Set(
        keys
          .slice(0, 400)
          .filter((k): k is string => typeof k === 'string' && /^\d+:\d+$/.test(k))
          .map((k) => `c:${k}`),
      );
      for (const room of socket.rooms) {
        if (room.startsWith('c:') && !wanted.has(room)) socket.leave(room);
      }
      socket.join([...wanted]);
    }));

    const t = wordsFor(socket.handshake.auth?.lang);
    const failed = t(SERVER_ERROR);
    const player = socket.data.player as Player | null;
    if (!player) {
      // Visitors get live pixels and boards (above); drawing needs an account.
      const signUp = t('Sign up or log in to draw.');
      socket.on('draw', (_msg: unknown, ack?: (r: DrawStatus) => void) => typeof ack === 'function' && ack({ ok: false, error: signUp }));
      socket.on('location', (_loc: unknown, ack?: (s: LocationStatus) => void) => typeof ack === 'function' && ack({ ok: false, reason: signUp }));
      return;
    }
    socket.join(`p:${player.id}`);
    socket.emit('me', { ...ownStats(player.id), account: accountOf(player.id) });
    const drawer = drawerFor(player, socket.data.perks as ReturnType<typeof perksFor>, t);
    socket.on('draw', guard('draw', { ok: false, error: failed } as DrawStatus, (msg: { on?: unknown; trip?: unknown }, ack) => {
      const r = drawer.draw(msg);
      if (typeof ack === 'function') ack(r);
    }));
    socket.on('location', guard('location', { ok: false, reason: failed } as LocationStatus, (loc: LocationPayload, ack) => {
      const r = drawer.locate(loc);
      if (typeof ack === 'function') ack(r);
    }));
  });

  return {
    http,
    io,
    store,
    /** One round of looking up borders ahead of time (see prepareBorders): how many lookups it made. */
    prepareBorders,
    /** Sends the alerts that are due (done every 30 s anyway). */
    sendAlerts,
    /** Sends the emails about the game that are due (done every 30 s anyway). */
    sendOwnerMail,
    /** Emails all players the news that is due (done every 30 s anyway). */
    sendNews,
    /** How many players get news by email (null: it is off). */
    newsReaders: () => newsMail && store.newsReaders(),
    /** Who the emails about the game go to: whoever looks after it, its address for questions, or nobody (null). */
    ownerMailTo: (): 'account' | 'contact' | null =>
      !ownerMail ? null : caretakerEmails().length ? 'account' : opts.contactEmail ? 'contact' : null,
    /** Forgets old trips (done every minute anyway). */
    forgetTrips,
    listen: () =>
      new Promise<number>((res) => {
        http.listen(opts.port, () => {
          const addr = http.address();
          res(typeof addr === 'object' && addr ? addr.port : opts.port);
        });
      }),
    close: () =>
      new Promise<void>((res) => {
        closing = true;
        saveTrips();
        newsMail?.close();
        // Big loops still filling in are finished first (they would be lost), for up to 10 s.
        if (fillTimer) clearImmediate(fillTimer);
        const until = Date.now() + 10_000;
        while (fills.length && Date.now() < until) fillTurn();
        if (fills.length) console.warn(`[fill] ${fills.length} big loop(s) were not finished before stopping.`);
        fills.length = 0;
        for (const t of [lbTimer, overviewTimer, ...backfillTimers, ...prepareTimers, ...compactTimers, alertTimer, ownerMailTimer, newsTimer, forgetTimer]) if (t) clearTimeout(t);
        io.close();
        http.close(() => {
          saveTrips(); // (what came in meanwhile)
          store.close();
          res();
        });
      }),
  };
}
