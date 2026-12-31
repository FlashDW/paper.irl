import type { Counts } from './levels.js';
import type { Streak } from './streak.js';

/** The four teams. Every player is on one: the team with the fewest players when they make their account. */
export type Team = 'red' | 'blue' | 'green' | 'yellow';
export const TEAMS: Team[] = ['red', 'blue', 'green', 'yellow'];
export const isTeam = (v: unknown): v is Team => TEAMS.includes(v as Team);
export const TEAM_COLORS: Record<Team, number> = { red: 0xe53935, blue: 0x1e6fe5, green: 0x2e9d48, yellow: 0xf2c200 };
/**
 * The same four teams in color-blind mode (client/src/teamColors.ts): shades that still go by their
 * names, and that are far apart with every kind of color blindness, by hue and by lightness
 * (tests/colors.test.ts). Change one, and change it in client/src/styles.css too.
 */
export const CLEAR_COLORS: Record<Team, number> = { red: 0xc92a20, blue: 0x1450b4, green: 0x46bd82, yellow: 0xffd633 };
export const TEAM_NAMES = { red: 'Red', blue: 'Blue', green: 'Green', yellow: 'Yellow' } as const satisfies Record<Team, string>;
/** Teams as stored and sent compactly: 1–4 (0: not drawn). */
export const TEAM_CODE: Record<Team, number> = { red: 1, blue: 2, green: 3, yellow: 4 };
export const teamOfCode = (code: number): Team | undefined => TEAMS[code - 1];
/** A count for every team, all 0. */
export const noTeams = (): Record<Team, number> => ({ red: 0, blue: 0, green: 0, yellow: 0 });

/**
 * A pixel on the map: which team holds it, and since when. Who drew it is never sent to anyone
 * (the leaderboards count it for them).
 */
export interface PixelDTO {
  x: number;
  y: number;
  team: Team;
  t: number;
}

export interface PlayerStats {
  username: string;
  team: Team;
  /** Pixels this player holds right now, and their place among everyone. */
  owned: number;
  rank: number;
  /** 1 to 6 (see shared/levels.ts), from the XP of the achievements earned. */
  level: number;
  /**
   * Stays the same when they change their username, which somebody else can have then: so that whoever
   * blocked them still has, and a report or the owner's tools reach the player that was meant.
   */
  key: string;
  /**
   * What you have done, counted for achievements, from which your XP and level follow (see
   * shared/levels.ts). Only present for your own account.
   */
  progress?: Counts;
  /** The days in a row you've drawn on (null: never yet). Only present for your own account. */
  streak?: Streak | null;
  /**
   * Another player's streak as it stands: the days in a row they've drawn on, 0 if it's over. (Not the
   * day they last drew.) Only present for a player looked up by name.
   */
  streakDays?: number;
  /** How you can sign in to your account: only present for your own. */
  account?: Account;
  /** Your account may set its location by hand (LOCATION_TESTERS): only present, and true, if so. */
  canSetLocation?: true;
  /** You look after the game (ADMINS, or the owner): reports, renaming and removing players. */
  isAdmin?: true;
}

/** Why a player is reported: an offensive username, cheating (a faked location), or something else. */
export type ReportReason = 'name' | 'cheating' | 'other';

/** A player others have reported, with their reports (newest first), for whoever looks after the game. */
export interface ReportedPlayer {
  username: string;
  /** As in PlayerStats: sent along to say who is meant, as somebody else may have the username by now. */
  key: string;
  team: Team;
  reports: { reason: ReportReason; note: string; at: number; by: string }[];
  /** The usernames they had before, if any, the latest first. */
  formerly?: string[];
  /** They can't change their username: whoever looks after the game gave them this one. */
  nameLocked?: true;
}

export interface LeaderboardEntry {
  username: string;
  team: Team;
  value: number;
  /** 1 to 6, as in PlayerStats. */
  level: number;
  /** As in PlayerStats. */
  key: string;
}

/** Leaderboard areas: your neighbourhood, city, country, or the whole world. Or you and your friends, wherever they play. */
export type BoardScope = 'hood' | 'city' | 'country' | 'world' | 'friends';
export const BOARD_SCOPES: BoardScope[] = ['hood', 'city', 'country', 'world', 'friends'];
/** Leaderboard time frames: pixels held now that were drawn today, this week (from Monday), this month, this year, or ever. */
export type Period = 'day' | 'week' | 'month' | 'year' | 'all';
export const PERIODS: Period[] = ['day', 'week', 'month', 'year', 'all'];
/** What they were up to version 1.5 of the app, and still are for it: the past 24 hours, 7 days, … */
export const PERIOD_MS: Record<Period, number> = {
  day: 24 * 3600_000,
  week: 7 * 24 * 3600_000,
  month: 30 * 24 * 3600_000,
  year: 365 * 24 * 3600_000,
  all: 0,
};

export interface Leaderboard {
  scope: BoardScope;
  period: Period;
  /**
   * The top players: pixels they hold right now (drawn within the period). The world's boards go on
   * with players who have none, at 0, as far as there is room, and friends' boards have them all.
   */
  entries: LeaderboardEntry[];
  teams: Record<Team, number>;
  /** World, all time: registered players. Friends: you and them. Otherwise: players with pixels on this board. */
  players: number;
  /** The asking player's own place (rank null: not on this board). */
  you?: { rank: number | null; value: number };
  /**
   * The area ranked (not for the world or friends). `status` explains a missing area: the OpenStreetMap
   * lookup is still running, failed, found nothing here ('ready'), or is turned off.
   */
  area?: {
    /** Neighbourhood: OpenStreetMap id ("r123"); city: a number; country: its ISO code ("fr"). */
    id: string | null;
    name: string;
    kind: string;
    status?: 'ready' | 'pending' | 'failed' | 'off';
    /** [west, south, east, north], when the area's outline is known. */
    bbox?: [number, number, number, number];
  };
}

/** Areas that can be drawn on the map and picked: every scope but the world and friends. */
export type AreaScope = Exclude<BoardScope, 'world' | 'friends'>;

/** The areas of one kind in a map view, for drawing their borders (GET /api/areas). */
export interface AreaMap {
  scope: AreaScope;
  period: Period;
  /**
   * Neighbourhoods or cities in view (countries ship with the game). `geometry` is left out for
   * areas the client said it already has.
   */
  areas: {
    id: string;
    name: string;
    kind: string;
    bbox: [number, number, number, number];
    geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  }[];
  /** Pixels per team in each area (by id), for coloring it by the team that holds the most. */
  scores: Record<string, Record<Team, number>>;
  /** Lookups for this view are still running: ask again shortly. */
  pending?: boolean;
  /** Some of this view could not be looked up just now (the map data server is busy); retried later. */
  failed?: boolean;
  /** The view is too large to show these borders. */
  zoomIn?: boolean;
}

export interface ServerConfig {
  gridLevel: number;
  chunkSize: number;
  overviewMaxZoom: number;
  devLocationAllowed: boolean;
  maxAccuracyMeters: number;
  /** Half-width, in cells, of the "nearby" leaderboard area. */
  nearbyRadius: number;
  /** The game's website (https://…), where players' own pages to invite friends are (null: not known). */
  site: string | null;
  /**
   * Ways to sign in that are set up on this server: email (confirming addresses, logging in with
   * them, resetting passwords), and the client ids for Google and Apple sign-in in a browser (null: off).
   */
  signIn: { email: boolean; google: string | null; apple: string | null };
  /**
   * The iPhone app: the oldest version that still works with this server (an older one asks the
   * player to update instead of starting the game; null: every version plays), the app's App Store
   * page, for the button to it (null: not given), and the app's own client ids for Google and Apple
   * sign-in (null: off). alerts: whether it can tell players when their land is taken (see server/alerts.ts).
   */
  app: { minVersion: string | null; storeUrl: string | null; google: string | null; apple: string | null; alerts: boolean };
}

/** An app version as on the App Store: one to three numbers with dots between, like 1.0 or 1.2.3. */
export const APP_VERSION_RE = /^\d{1,6}(\.\d{1,6}){0,2}$/;

/**
 * Whether app version `version` comes before `min` (1.2 before 1.10; 1.0 and 1.0.0 are the same).
 * If either can't be read, it doesn't: an app is never shut out by mistake.
 */
export function versionBefore(version: string, min: string): boolean {
  if (!APP_VERSION_RE.test(version) || !APP_VERSION_RE.test(min)) return false;
  const a = version.split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}

export interface AuthResult {
  token: string;
  username: string;
  team: Team;
  /** A new account was made (signing in with Google or Apple for the first time, or starting without). */
  created?: boolean;
  /** The new player was invited by this friend (their username). */
  friend?: string;
  /** The team that friend is on: theirs too, unless they picked another one. */
  friendTeam?: Team;
}

/** Someone you play with, such as the friend who invited you (GET /api/inviter), and the team they are on. */
export interface Friend {
  username: string;
  team: Team;
}

/**
 * The shape of what you drew on a trip (GET /api/drawing), row by row from the top: a character for
 * each block of it (see shared/drawing.ts).
 */
export interface Drawing {
  rows: string[];
  /** How far they went in it (m). Less than their device counted: a piece is missing (the server restarted on the way). */
  meters: number;
}

/** A friend you invited has joined, or (`counted`) you and a friend both have the XP for playing together. */
export interface FriendNews {
  /** The friend (null: the one who invited you has deleted their account since). */
  username: string | null;
  counted: boolean;
  /**
   * They have joined, but on another team than yours. (`username` is null then: versions before 1.6
   * would say that they joined your team.)
   */
  apart?: Friend;
}

/** Your invitations, both ways (GET /api/invites). */
export interface Invites {
  /** The team you're on. */
  team: Team;
  /** Who invited you, if someone did (username and team null: their account is gone); `counted`: you both have the XP for it. */
  by: { username: string | null; team: Team | null; counted: boolean } | null;
  /** Who joined by your invitation, the newest first; `counted`: you both have the XP for it. */
  friends: { username: string; team: Team; counted: boolean }[];
  /** You can still say who invited you, and pick their team or another one: you haven't drawn anything yet. */
  canJoin: boolean;
}

/**
 * Your friends (GET /api/friends): only you see them. `value` is the pixels each holds right now. Two
 * players are friends once one has asked and the other has said yes, or by an invitation.
 */
export interface Friends {
  /** Those with the most pixels first. */
  friends: LeaderboardEntry[];
  /** Who wants to be your friend, the latest first. */
  asking: LeaderboardEntry[];
  /** Who you have asked, without a yes so far, the latest first. (If they say no, you aren't told.) */
  asked: LeaderboardEntry[];
  /** You look for friends in your contacts, and others who do can find you in theirs. */
  contacts: boolean;
}
/**
 * Answer to POST /api/friends/contacts: the players in your contacts who can be found and aren't your
 * friends yet, each with the code (shared/contacts.ts) of the address they were found by. `on`: whether you
 * look for them at all.
 */
export interface FromContacts {
  on: boolean;
  found: { code: string; player: LeaderboardEntry }[];
}
/** Answer to asking someone (POST /api/friends): friends now, or already, if they had asked you. */
export interface FriendAsked {
  username: string;
  state: 'asked' | 'friends';
  friends: Friends;
}
/** Something about your friends has changed ('friends' event): who `asks` you, or is now one as they said yes, or neither. */
export type FriendsChange = { username: string; now: 'asks' | 'friends' } | { username: null };

/** Ways to sign in besides a username and password. */
export type LoginProvider = 'google' | 'apple';

/** How a player can sign in to their account (shown to them only). */
export interface Account {
  hasPassword: boolean;
  /** The confirmed email: for logging in with it and resetting a forgotten password. */
  email: string | null;
  /** An address a confirmation link was sent to, not confirmed yet. */
  pendingEmail: string | null;
  /** Google and Apple accounts that open this one. */
  logins: LoginProvider[];
  /** The username can't be changed: whoever looks after the game gave them this one. */
  nameLocked?: true;
}

/**
 * The account a Google or Apple account opens already, when it can't be added to the one you have
 * (`opens` in that answer).
 */
export interface OtherAccount {
  username: string;
  team: Team;
}

/** An account with no login at all: no password, and neither Google nor Apple. */
export const noLogin = (a: Account) => !a.hasPassword && !a.logins.length;

/**
 * Whether nobody could get back into an account without the login on this phone: a player who has started
 * without signing in (the server's Store.unsaved goes by the same).
 */
export const isUnsaved = (a: Account) => noLogin(a) && !a.email;

/**
 * Answer to signing in with Google or Apple: signed in, or (the first time) a username to pick:
 * finish with the ticket (for 15 minutes).
 */
export type SignInReply = AuthResult | { needsName: true; ticket: string; suggestion: string; email: string | null };

export interface LocationPayload {
  lat: number;
  lng: number;
  accuracy: number;
  simulated?: boolean;
  /**
   * How long ago (ms) the device took this fix, for fixes sent late: held back while the connection
   * was down, or recorded by the iPhone app while it was in the background (up to LATE_FIX_MAX_MS
   * late). Missing: just now.
   */
  age?: number;
}

/**
 * Fixes sent late (held back while offline, or recorded with the phone locked) are still drawn when
 * they arrive up to this late: a day, for a walk with the phone locked and the app opened the next
 * morning.
 */
export const LATE_FIX_MAX_MS = 24 * 60 * 60_000;

/**
 * Where the iPhone app sends the walk it records while the phone is locked, as it goes (POST, with the
 * player's login as a bearer token): `{ trip, fixes }`, each fix a LocationPayload saying how late it
 * is. They are drawn at once, on the trip's trail, so other players see the walk as it happens. The
 * answer is a TripUploadReply.
 */
export const TRIP_UPLOAD_PATH = '/api/trip';
/** At most this many fixes in one upload. */
export const TRIP_UPLOAD_MAX = 500;
/** What an upload drew: each fix's DrawnStep, in order (those that could be drawn), for the page to count. */
export type TripUploadReply = { ok: true; drawn: DrawnStep[] } | { ok: false; error: string };

/** What one location update drew, while drawing is on. */
export interface DrawnStep {
  /** Pixels that turned your team's color (the trail and any loop filled in). */
  painted: number;
  /** Metres of trail added (0 when this fix started a new stretch, or could not be used). */
  meters: number;
  /** Loops closed by this move that surrounded something. */
  loops?: number;
  /** Of `painted`, the pixels inside closed loops. */
  filled?: number;
  /**
   * A big loop is being filled in the background: about how many pixels it covers. The player is
   * sent 'loopFilled' ({ filled }: how many turned their color) when it is done.
   */
  filling?: number;
  /** Of `loops`, how many are big ones being filled in the background (counted when done). */
  bigLoops?: number;
  /** Why this fix drew nothing (too imprecise), to show the player. */
  note?: string;
  /** The cells the trail went through on this move, in order: x, y, x, y… (for the trail highlight). */
  path?: number[];
  /** This move started a new stretch of trail (no line from the last one). */
  restart?: boolean;
}

export type LocationStatus =
  | { ok: true; x: number; y: number; drawn?: DrawnStep }
  | { ok: false; reason: string };

/** Answer to 'draw' (start or stop drawing). */
export type DrawStatus = { ok: true; drawing: boolean } | { ok: false; error: string };

/**
 * The drawn pixels of a chunk (CHUNK_SIZE² cells, see shared/grid.ts), for the map: flat runs
 * [start, length, team code, …] where start = y * CHUNK_SIZE + x within the chunk, running row by
 * row (a run can carry on into the next row). Pixels in no run are not drawn. Sent by
 * GET /api/chunks/:cx/:cy (every drawn pixel) and the live 'runs' event (pixels that changed).
 */
export interface ChunkRuns {
  cx: number;
  cy: number;
  runs: number[];
  /** Live updates only: pixels no longer drawn (an account was deleted), as [start, length, …]. */
  cleared?: number[];
}

/**
 * A loop was just closed and filled ('fill' event, to whoever watches its chunks and to the player
 * who closed it): what it filled, for the map to show it flooding in from where it closed. Sent
 * before the pixels themselves ('runs').
 */
export interface FillEvent {
  /** Goes up with each loop, also after the server has restarted. */
  id: number;
  team: Team;
  /** The cell that closed the loop. */
  at: [x: number, y: number];
  /** Rows of cells filled: flat [y, x0, x1, …] (x1 included), each row `step` cells tall. */
  spans: number[];
  /** 1, or more for huge loops (only every step-th row is sent). */
  step: number;
  /** How many pixels it filled (about, for big loops). */
  count: number;
  /** Big loops fill in over a few seconds: 'fillDone' with the same id follows. */
  big: boolean;
  /** Only to the player who closed it. */
  mine?: true;
  /**
   * Only to them: what was drawn inside before (left out: nothing), as flat runs [y, x0, x1, team code, …]
   * of squares `step` cells a side (y and x in squares from the grid's top left; x1 included).
   */
  before?: { step: number; runs: number[] };
}

/**
 * The loops you closed on a trip (GET /api/loops), in the order you did: for the app to play again those
 * it missed while the phone was locked, say.
 */
export interface TripLoops {
  loops: FillEvent[];
}

/**
 * One historical edit for time-lapse replay: [x, y, color, time], and a 1 at the end for the
 * pixels of a filled-in loop (all of a loop's pixels have the same time). The time says which hour it was
 * drawn in, no more: the seconds in it only put the hour's edits in the order they play (server/hourly.ts).
 */
export type EditTuple = [x: number, y: number, color: number, t: number, fill?: 1];

/**
 * The history of a part of the map (GET /api/edits), oldest first. Zoomed out, x and y don't count
 * pixels but squares of `step` × `step` of them, from the grid's top left: each with the color of the
 * newest pixel drawn in it.
 */
export interface History {
  edits: EditTuple[];
  /** A power of two (1: pixels). */
  step: number;
}
