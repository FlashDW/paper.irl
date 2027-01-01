/**
 * Persistence layer. All SQL lives here so the store can later be swapped for
 * PostgreSQL/PostGIS without touching game logic.
 */
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { hashToken, newToken } from './auth.js';
import { INVITE_PIXELS, STAT_KEYS, levelOf, xpOf, type Counts, type StatKey } from '../shared/levels.js';
import {
  TEAMS,
  TEAM_CODE,
  TEAM_COLORS,
  noTeams,
  teamOfCode,
  type EditTuple,
  type FillEvent,
  type Invites,
  type LeaderboardEntry,
  type LoginProvider,
  type PixelDTO,
  type PlayerStats,
  type Team,
  type ReportReason,
} from '../shared/protocol.js';
import { CHUNK_SIZE, type Cell, type Span } from '../shared/grid.js';
import { CHUNK_PIXELS, teamRuns } from '../shared/runs.js';
import {
  BLOCK,
  BLOCK_PIXELS,
  BLOCK_ROW,
  BLOCK_SHIFT,
  Reader,
  Writer,
  blockId,
  blockXY,
  decodeBlock,
  eachRun,
  emptyBlock,
  encodeBlock,
  pixelIndex,
  type BlockPixels,
} from './blocks.js';
import { PLACE_TILE_LEVEL } from './places.js';
import type { AlertKind, LandAlert, LostPiece } from '../shared/alerts.js';
import type { Lang } from '../shared/i18n.js';
import type { Streak } from '../shared/streak.js';

export interface Player {
  id: number;
  username: string;
  team: Team;
}

/** A leaderboard row as counted: who, and how many pixels. (What players see of it: see `listed`.) */
export interface BoardRow extends Player {
  value: number;
}

export type { LoginProvider };
export type EmailLinkKind = 'confirm' | 'reset';

export interface StoredHood {
  id: string;
  name: string;
  kind: string;
  area: number;
  west: number;
  south: number;
  east: number;
  north: number;
  rings: string; // JSON: [lng, lat][][]
}

/** A report of a player (their account's `id`), with both players' usernames. */
export interface ReportRow {
  id: number;
  player: string;
  team: Team;
  reporter: string;
  reason: ReportReason;
  note: string;
  at: number;
}

/** A pixel that changed hands: who held it before (null: nobody), and for which team. */
export interface Painted {
  pixel: PixelDTO;
  prevOwnerId: number | null;
  prevTeam: Team | null;
}

/**
 * 1: two canvases, teams, passwords. 2: session tokens stored hashed. 3: each pixel records the city
 * and country it is in (for city and country leaderboards). 4: one map, four teams, drawn by walking.
 * 5: the map is stored in compressed blocks of 64 × 64 pixels, leaderboards count pixels per ~1 km
 * tile and hour, and history is kept as strokes rather than a row per pixel.
 * Upgrading from 0–3 to 4 starts the game afresh: accounts and sign-ins are kept (each player is put
 * on a new random team), everything drawn and earned is erased, after a copy of the old database is
 * saved in "backups". Upgrading from 4 to 5 keeps everything: the pixels and their history are
 * converted (a copy of the database is saved in "backups" first).
 */
const SCHEMA_VERSION = 5;

/**
 * Raise this to clear the map once, the next time the server starts: every pixel, trail, filled
 * loop, leaderboard count, time-lapse stroke, level and achievement is erased. Accounts, teams,
 * signed-in devices and the looked-up places and borders stay. A copy of the database is saved in
 * "backups" first (and nothing is erased if it cannot be). The number done is kept in game_state.
 * 1: December 2026, clearing test drawing made with the location simulator.
 * 2: December 2026, a fresh map again, asked for by the game's owner.
 */
export const MAP_RESET = 2;
/** What a map reset erases. */
const MAP_TABLES = ['blocks', 'held', 'strokes', 'ownership', 'progress', 'progress_marks', 'streaks', 'losses', 'friend_losses', 'lost_pixels', 'alerts', 'week_start'];

/** A trip as it is saved (see 'trips'): the app's id for it, when it last drew or ended, how far it went (m), and its shape. */
export interface SavedTrip {
  trip: number;
  at: number;
  meters: number;
  shape: Uint8Array;
}

/** Everything kept about a player, by table (see deletePlayer): each has a player_id column. */
const PLAYER_TABLES = ['sessions', 'held', 'strokes', 'ownership', 'progress', 'progress_marks', 'streaks', 'invites', 'friends', 'emails', 'logins', 'apple_tokens', 'email_links', 'reports', 'push_devices', 'losses', 'friend_losses', 'lost_pixels', 'alerts', 'week_start', 'former_names', 'name_locks', 'news_links', 'trips', 'trip_loops', 'findable'];

const TEAM_CHECK = `CHECK (team IN (${TEAMS.map((t) => `'${t}'`).join(', ')}))`;
const PLAYERS = (name: string) => `
  CREATE TABLE IF NOT EXISTS ${name} (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    team          TEXT NOT NULL ${TEAM_CHECK},
    created_at    INTEGER NOT NULL
  );`;
// One row per signed-in device. 'token' holds the SHA-256 of the device's token, never the token.
const SESSIONS = (name: string) => `
  CREATE TABLE IF NOT EXISTS ${name} (
    token      TEXT PRIMARY KEY,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    created_at INTEGER NOT NULL
  );`;

const SCHEMA = `
  ${PLAYERS('players')}
  ${SESSIONS('sessions')}
  -- The map, in blocks of 64 × 64 pixels (id: by * 2^24 + bx); blocks nobody has drawn in are not
  -- stored. data: every pixel's team, who drew it (for leaderboards only, never shown on the map)
  -- and the minute they did, run-length encoded (see server/blocks.ts). n: pixels drawn; sx, sy:
  -- the sums of their x and y within the block (for the heat map); last_team, last_at: the team
  -- code and minute of the newest pixel (for zoomed-out tiles).
  CREATE TABLE IF NOT EXISTS blocks (
    id        INTEGER PRIMARY KEY,
    n         INTEGER NOT NULL,
    sx        INTEGER NOT NULL,
    sy        INTEGER NOT NULL,
    last_team INTEGER NOT NULL,
    last_at   INTEGER NOT NULL,
    data      BLOB NOT NULL
  );
  -- How many pixels each player holds in each ~1 km map tile (keyed as in place_tiles), by the hour
  -- they were drawn (hours since 1970; 0: over 400 days ago). For the leaderboards of cities,
  -- countries and time frames: the tile says which city and country, the hour which time frames.
  CREATE TABLE IF NOT EXISTS held (
    tile      TEXT NOT NULL,
    player_id INTEGER NOT NULL REFERENCES players(id),
    hour      INTEGER NOT NULL,
    n         INTEGER NOT NULL,
    PRIMARY KEY (tile, player_id, hour)
  ) WITHOUT ROWID;
  -- What was drawn, for time-lapse replay, per chunk of 256 × 256 pixels (cy * 2^24 + cx), in the
  -- order drawn. kind 0: pixels that changed team, in order, each with its time (a player's run of
  -- them in a chunk over a few minutes is one stroke); kind 1: the rows of a filled-in loop, all at
  -- time t. team: the team code. See recordCells and recordFill.
  CREATE TABLE IF NOT EXISTS strokes (
    id        INTEGER PRIMARY KEY,
    chunk     INTEGER NOT NULL,
    player_id INTEGER NOT NULL REFERENCES players(id),
    team      INTEGER NOT NULL,
    kind      INTEGER NOT NULL,
    t         INTEGER NOT NULL,
    data      BLOB NOT NULL
  );
  -- Pixels each player holds right now.
  CREATE TABLE IF NOT EXISTS ownership (
    player_id INTEGER PRIMARY KEY REFERENCES players(id),
    owned     INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID;
  -- Cached neighbourhood boundaries (from OpenStreetMap) for local leaderboards.
  CREATE TABLE IF NOT EXISTS neighbourhoods (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    kind       TEXT NOT NULL,
    area       REAL NOT NULL,
    west REAL NOT NULL, south REAL NOT NULL, east REAL NOT NULL, north REAL NOT NULL,
    rings      TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );
  -- Which map tiles have already been looked up.
  CREATE TABLE IF NOT EXISTS hood_coverage (
    tile       TEXT PRIMARY KEY,
    fetched_at INTEGER NOT NULL
  );
  -- Cities and countries, for city and country leaderboards.
  CREATE TABLE IF NOT EXISTS areas (
    id   INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('city', 'country')),
    key  TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
  );
  -- The city and country of each looked-up ~1 km map tile (ids in "areas"; 0 = none).
  CREATE TABLE IF NOT EXISTS place_tiles (
    tile       TEXT PRIMARY KEY,
    city       INTEGER NOT NULL,
    country    INTEGER NOT NULL,
    fetched_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  -- What each player has done, for achievements and levels (see shared/levels.ts): one row per count.
  CREATE TABLE IF NOT EXISTS progress (
    player_id INTEGER NOT NULL REFERENCES players(id),
    stat      TEXT NOT NULL,
    value     INTEGER NOT NULL,
    PRIMARY KEY (player_id, stat)
  ) WITHOUT ROWID;
  -- The different days each player has drawn on (kind: the count they add to; a day is a day number,
  -- by the calendar where they are: see shared/streak.ts. Up to December 2026, a UTC one). Rows of
  -- kind 'places' from an earlier version are no longer used.
  CREATE TABLE IF NOT EXISTS progress_marks (
    player_id INTEGER NOT NULL REFERENCES players(id),
    kind      TEXT NOT NULL,
    mark      INTEGER NOT NULL,
    PRIMARY KEY (player_id, kind, mark)
  ) WITHOUT ROWID;
  -- The days in a row each player last drew on: the first and the last of them (day numbers as
  -- above). reminded: the day they were last told that their streak is about to end.
  CREATE TABLE IF NOT EXISTS streaks (
    player_id INTEGER PRIMARY KEY REFERENCES players(id),
    first_day INTEGER NOT NULL,
    last_day  INTEGER NOT NULL,
    reminded  INTEGER NOT NULL DEFAULT 0
  );
  -- Players who joined by a friend's invitation, and whose (NULL: that friend has deleted their
  -- account). counted: they have drawn enough since, so both have the XP for it (see countInvite).
  CREATE TABLE IF NOT EXISTS invites (
    player_id  INTEGER PRIMARY KEY REFERENCES players(id),
    inviter_id INTEGER REFERENCES players(id),
    created_at INTEGER NOT NULL,
    counted    INTEGER NOT NULL DEFAULT 0
  );
  -- Friends, one row for two of them: player_id asked friend_id. state: 'asked' (no answer yet),
  -- 'friends', 'refused' (friend_id said no: player_id isn't told, and still sees it as asked), or
  -- 'blocked' (friend_id has blocked player_id, who isn't told either: at is when they last asked, 0 if
  -- they haven't). at: when that was; told: whether the alert about it has gone out (see FriendAlerts).
  -- (These rows go with either player by themselves, so that an earlier version of the server can
  -- delete one.)
  CREATE TABLE IF NOT EXISTS friends (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    friend_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    state     TEXT NOT NULL CHECK (state IN ('asked', 'friends', 'refused', 'blocked')),
    at        INTEGER NOT NULL,
    told      INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (player_id, friend_id)
  ) WITHOUT ROWID;
  -- Players who look for friends in their iPhone's contacts. Only they can be found that way, by others who do
  -- too and have their email (at: since when they do). What is in anyone's contacts is never kept.
  CREATE TABLE IF NOT EXISTS findable (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    at        INTEGER NOT NULL
  );
  -- City borders (GeoJSON Polygon/MultiPolygon, from OpenStreetMap) for drawing on the map.
  -- geometry NULL: looked up, but OpenStreetMap has no outline for this city (e.g. a village point).
  CREATE TABLE IF NOT EXISTS area_shapes (
    id         INTEGER PRIMARY KEY,
    osm        TEXT,
    west REAL, south REAL, east REAL, north REAL,
    geometry   TEXT,
    fetched_at INTEGER NOT NULL
  );
  -- Settings of the game itself, such as 'map_reset': the last MAP_RESET done; what the emails to its
  -- owner have told so far (see ownerMail.ts); and how far each email with news has got (newsMail.ts).
  CREATE TABLE IF NOT EXISTS game_state (
    key   TEXT PRIMARY KEY,
    value INTEGER NOT NULL
  ) WITHOUT ROWID;
  -- A player's email address, once they have confirmed it (by a link sent to it): for logging in
  -- with it and resetting a forgotten password. 'lang': the language to write to it in.
  CREATE TABLE IF NOT EXISTS emails (
    player_id    INTEGER PRIMARY KEY REFERENCES players(id),
    email        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    confirmed_at INTEGER NOT NULL,
    lang         TEXT NOT NULL DEFAULT 'en'
  );
  -- Signing in with Google or Apple: which account each of their accounts opens ('subject': the
  -- provider's id for it).
  CREATE TABLE IF NOT EXISTS logins (
    provider   TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
    subject    TEXT NOT NULL,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (provider, subject)
  ) WITHOUT ROWID;
  -- For players who signed in with Apple in the iPhone app: Apple's token for ending that connection
  -- when they delete their account or disconnect Apple (see server/apple.ts), and the client id it is
  -- for. It is no use to anyone without the game's own Apple key.
  CREATE TABLE IF NOT EXISTS apple_tokens (
    player_id INTEGER NOT NULL REFERENCES players(id),
    subject   TEXT NOT NULL,
    client_id TEXT NOT NULL,
    token     TEXT NOT NULL,
    PRIMARY KEY (player_id, subject)
  ) WITHOUT ROWID;
  -- Players reported by other players, for the game's owner to look at (one report per player and
  -- reporter: reporting again replaces it). reason: 'name', 'cheating' or 'other'; note: their words.
  CREATE TABLE IF NOT EXISTS reports (
    player_id   INTEGER NOT NULL REFERENCES players(id),
    reporter_id INTEGER NOT NULL REFERENCES players(id),
    reason      TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (player_id, reporter_id)
  ) WITHOUT ROWID;
  -- Usernames players had before: one row for each change, in order (by rowid). They aren't kept for
  -- anyone, but until somebody else has one, it still leads to the player who had it last (to log in,
  -- say, or an invitation they sent). barred: the game's owner took it away (an offensive one, say), so
  -- nobody else can have it, and they only once the owner lets them change their name again. (These two
  -- tables go with the player by themselves, so that an earlier version of the server can delete one.)
  CREATE TABLE IF NOT EXISTS former_names (
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    name       TEXT NOT NULL COLLATE NOCASE,
    changed_at INTEGER NOT NULL,
    barred     INTEGER NOT NULL DEFAULT 0
  );
  -- Players whose username the game's owner changed: they can't change it themselves.
  CREATE TABLE IF NOT EXISTS name_locks (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    at        INTEGER NOT NULL
  );
  -- The pixels each player had ever drawn when the week in the owner's weekly summary began: what
  -- they draw in it is what they have more.
  CREATE TABLE IF NOT EXISTS week_start (
    player_id INTEGER PRIMARY KEY REFERENCES players(id),
    painted   INTEGER NOT NULL
  );
  -- Links sent by email, to confirm an address or reset a password. 'token' holds the SHA-256 of the
  -- link's secret, never the secret; each works once, until 'expires_at'.
  CREATE TABLE IF NOT EXISTS email_links (
    token      TEXT PRIMARY KEY,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    kind       TEXT NOT NULL CHECK (kind IN ('confirm', 'reset')),
    email      TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  -- The link in a player's emails with news that stops them (see newsMail.ts): its secret, made for the
  -- first one, and when they used it ('stopped_at'; null: they get the news). (It goes with the player by
  -- itself, so that an earlier version of the server can delete one.)
  CREATE TABLE IF NOT EXISTS news_links (
    player_id  INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    token      TEXT NOT NULL UNIQUE,
    stopped_at INTEGER
  );
  -- The trip each player is drawing (over: 0) and the last one that is over (1), so that a restart of the
  -- server doesn't lose a piece of the picture they can share after: the app's id for it, when it last
  -- drew or ended, how far it went (m), and its shape (see shared/drawing.ts). Forgotten an hour after
  -- its end, or a day after it last drew. (It goes with the player by itself, so that an earlier version
  -- of the server can delete one.)
  CREATE TABLE IF NOT EXISTS trips (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    over      INTEGER NOT NULL,
    trip      REAL NOT NULL,
    at        INTEGER NOT NULL,
    meters    INTEGER NOT NULL,
    shape     BLOB NOT NULL,
    PRIMARY KEY (player_id, over)
  );
  -- The loops closed on those trips, for the app to show the ones it missed while the phone was locked (a
  -- FillEvent each, as JSON, by its id). They are forgotten with their trip.
  CREATE TABLE IF NOT EXISTS trip_loops (
    id        INTEGER PRIMARY KEY,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    trip      REAL NOT NULL,
    data      TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS trip_loops_player ON trip_loops (player_id, trip, id);
  -- iPhones that get alerts: the address Apple gave the phone ('device'), its time zone (for none at
  -- night) and language, what it wants them about ('kinds': see shared/alerts.ts, separated by spaces),
  -- and the login on it (as in sessions), which it goes with: once logged out, no more alerts.
  CREATE TABLE IF NOT EXISTS push_devices (
    session    TEXT PRIMARY KEY,
    device     TEXT NOT NULL UNIQUE,
    player_id  INTEGER NOT NULL REFERENCES players(id),
    zone       TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    kinds      TEXT NOT NULL DEFAULT 'land',
    lang       TEXT NOT NULL DEFAULT 'en'
  ) WITHOUT ROWID;
  CREATE TRIGGER IF NOT EXISTS push_devices_logout AFTER DELETE ON sessions
    BEGIN DELETE FROM push_devices WHERE session = OLD.token; END;
  -- Pixels other teams took from players with alerts on, not told yet: by the team that took them.
  -- since, last_at: when it (last) began and last took some; piece: the most taken at once, and x, y:
  -- a cell in the middle of that.
  CREATE TABLE IF NOT EXISTS losses (
    player_id INTEGER NOT NULL REFERENCES players(id),
    team      TEXT NOT NULL,
    n         INTEGER NOT NULL,
    since     INTEGER NOT NULL,
    last_at   INTEGER NOT NULL,
    x         INTEGER NOT NULL,
    y         INTEGER NOT NULL,
    piece     INTEGER NOT NULL,
    PRIMARY KEY (player_id, team)
  ) WITHOUT ROWID;
  -- How many of those a friend of theirs took, and when last, to say so by name. (These rows go with
  -- either player by themselves, so that an earlier version of the server can delete one.)
  CREATE TABLE IF NOT EXISTS friend_losses (
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    friend_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    team      TEXT NOT NULL,
    n         INTEGER NOT NULL,
    last_at   INTEGER NOT NULL,
    PRIMARY KEY (player_id, friend_id, team)
  ) WITHOUT ROWID;
  -- Which pixels those were, and what the last alert was about, for the app to play it: a row for each move of
  -- whoever took them, in that order (by id). loop: the id of the loop that filled them in (0: drawn over on the
  -- way); data: rows of cells (see keepLost); alert: when the alert about them was sent (NULL: not told yet).
  -- Not when they were taken. (These rows go with either player by themselves, too.)
  CREATE TABLE IF NOT EXISTS lost_pixels (
    id        INTEGER PRIMARY KEY,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    taker_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    team      TEXT NOT NULL,
    loop      INTEGER NOT NULL,
    data      BLOB NOT NULL,
    alert     INTEGER
  );
  -- The last alert each player got (taken: pixels by team, friends: those that friends took, both as
  -- JSON), for the app to show where it was.
  CREATE TABLE IF NOT EXISTS alerts (
    player_id INTEGER PRIMARY KEY REFERENCES players(id),
    at        INTEGER NOT NULL,
    taken     TEXT NOT NULL,
    x         INTEGER NOT NULL,
    y         INTEGER NOT NULL,
    friends   TEXT NOT NULL DEFAULT '[]'
  );
`;

const INDEXES = `
  CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player_id);
  CREATE INDEX IF NOT EXISTS logins_player ON logins (player_id);
  CREATE INDEX IF NOT EXISTS reports_reporter ON reports (reporter_id);
  CREATE INDEX IF NOT EXISTS former_names_player ON former_names (player_id);
  CREATE INDEX IF NOT EXISTS former_names_name ON former_names (name);
  CREATE INDEX IF NOT EXISTS email_links_player ON email_links (player_id, kind);
  CREATE INDEX IF NOT EXISTS push_devices_player ON push_devices (player_id);
  CREATE INDEX IF NOT EXISTS invites_inviter ON invites (inviter_id);
  CREATE INDEX IF NOT EXISTS friends_friend ON friends (friend_id);
  CREATE INDEX IF NOT EXISTS lost_pixels_player ON lost_pixels (player_id, alert);
  CREATE INDEX IF NOT EXISTS lost_pixels_taker ON lost_pixels (taker_id);
  CREATE INDEX IF NOT EXISTS ownership_rank ON ownership (owned DESC);
  CREATE INDEX IF NOT EXISTS hoods_bbox ON neighbourhoods (west, east, south, north);
  CREATE INDEX IF NOT EXISTS held_hour ON held (hour);
  CREATE INDEX IF NOT EXISTS strokes_chunk ON strokes (chunk, id);
  CREATE INDEX IF NOT EXISTS place_tiles_city ON place_tiles (city);
  CREATE INDEX IF NOT EXISTS place_tiles_country ON place_tiles (country);
  CREATE INDEX IF NOT EXISTS area_shapes_bbox ON area_shapes (west, east, south, north);
`;

/**
 * Streaks came later (December 2026): each player's starts from the days they had drawn on by then.
 * (Days in a row all have the same day number less their place in the list.)
 */
const STREAKS_FROM_DAYS = `
  WITH runs AS (
    SELECT player_id, MIN(mark) AS first_day, MAX(mark) AS last_day FROM
      (SELECT player_id, mark, mark - ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY mark) AS run
       FROM progress_marks WHERE kind = 'days')
    GROUP BY player_id, run
  )
  INSERT INTO streaks (player_id, first_day, last_day)
    SELECT player_id, MAX(first_day), MAX(last_day) FROM runs GROUP BY player_id;
  WITH runs AS (
    SELECT player_id, COUNT(*) AS n FROM
      (SELECT player_id, mark, mark - ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY mark) AS run
       FROM progress_marks WHERE kind = 'days')
    GROUP BY player_id, run
  )
  INSERT INTO progress (player_id, stat, value)
    SELECT player_id, 'streak', MAX(n) FROM runs GROUP BY player_id;
`;

/** Friends came later too (December 2026): whoever had joined by a friend's invitation starts out as their friend. */
const FRIENDS_FROM_INVITES = `
  INSERT INTO friends (player_id, friend_id, state, at, told)
    SELECT player_id, inviter_id, 'friends', created_at, 1 FROM invites WHERE inviter_id IS NOT NULL;
`;

/** Tables of an older game, erased when upgrading to version 4 (the lookup caches are kept). */
const OLD_GAME_TABLES = ['pixels', 'edits', 'ownership', 'charges', 'progress', 'progress_marks', 'meta'];

/** A player's pixels changed within a chunk over at most this long (and this many) make one stroke. */
const STROKE_MS = 10 * 60_000;
const STROKE_MAX = 2000;
/** Counts of pixels drawn longer ago than this are merged into one (no time frame goes back so far). */
const HELD_KEEP_HOURS = 400 * 24;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const CHUNK_SHIFT = Math.log2(CHUNK_SIZE);

/** At most this much (bytes) is kept of the pixels taken from a player, for one alert: some 20,000 rows of them. */
const LOST_BYTES = 80_000;

/** A stroke still being added to (see recordCells). */
interface OpenStroke {
  id: number;
  team: number;
  t0: number;
  lastT: number;
  x: number;
  y: number;
  count: number;
  w: Writer;
}

/** What there is between two players (see the friends table): `by` asked `to`. */
export interface Friendship {
  by: number;
  to: number;
  state: 'asked' | 'friends' | 'refused' | 'blocked';
  at: number;
}

/** Pixels a team took from a player since their last alert about that team (see the losses table). */
export interface Loss {
  team: Team;
  n: number;
  since: number;
  last_at: number;
  x: number;
  y: number;
  piece: number;
}

/** Those of them that a friend took: the friend's id, for which team, how many, and when last (see friend_losses). */
export interface FriendLoss {
  id: number;
  team: Team;
  n: number;
  last_at: number;
}

/** An alert as it is saved: friends by their id, as they may change their username or be friends no more. */
export type SavedAlert = Omit<LandAlert, 'friends' | 'replay'> & { friends: Omit<FriendLoss, 'last_at'>[] };

/** A piece of the history, as in the table `strokes`. */
export interface StrokeRow {
  id: number;
  chunk: number;
  team: number;
  kind: number;
  t: number;
  data: Uint8Array;
}

/** A stored block, with or without its pixels. */
interface BlockRow {
  id: number;
  n: number;
  sx: number;
  sy: number;
  last_team: number;
  last_at: number;
  data?: Uint8Array;
}

/** Changes to the held counts, added up before they are written. */
class HeldChanges {
  private map = new Map<string, { tile: string; player: number; hour: number; n: number }>();
  private last: { tile: string; player: number; hour: number; n: number } | null = null;
  add(tile: string, player: number, hour: number, n: number) {
    let e = this.last;
    if (!e || e.tile !== tile || e.player !== player || e.hour !== hour) {
      const key = `${tile}|${player}|${hour}`;
      e = this.map.get(key) ?? null;
      if (!e) this.map.set(key, (e = { tile, player, hour, n: 0 }));
      this.last = e;
    }
    e.n += n;
  }
  get entries() {
    return this.map.values();
  }
}

/** Deals players out to the teams in turn, in a random order (so the teams differ by at most one). */
const DEAL_TEAMS_SQL = `CASE (ROW_NUMBER() OVER (ORDER BY random()) - 1) % ${TEAMS.length} ${TEAMS.map((t, i) => `WHEN ${i} THEN '${t}'`).join(' ')} END`;

export class Store {
  private db: DatabaseSync;
  private q!: Record<string, ReturnType<DatabaseSync['prepare']>>;
  /** From a pixel to its ~1 km map tile (see places.ts): x >> placeShift. */
  private placeShift: number;
  /** Strokes still being added to, by player and chunk. */
  private openStrokes = new Map<string, OpenStroke>();

  /** `gridLevel`: the grid level of the game's pixels (21 unless configured otherwise). */
  constructor(private path: string, private gridLevel = 21) {
    this.placeShift = gridLevel - PLACE_TILE_LEVEL;
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // busy_timeout: if another process briefly holds the database, wait instead of failing.
    this.db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    this.migrate();
    this.q ??= this.prepareQueries();
  }

  /** The statements the store runs, prepared once (the tables must exist). */
  private prepareQueries(): Record<string, ReturnType<DatabaseSync['prepare']>> {
    const p = (sql: string) => this.db.prepare(sql);
    return {
      insertPlayer: p('INSERT INTO players (username, password_hash, team, created_at) VALUES (?, ?, ?, ?)'),
      insertSession: p('INSERT INTO sessions (token, player_id, created_at) VALUES (?, ?, ?)'),
      deleteSession: p('DELETE FROM sessions WHERE token = ?'),
      deleteOtherSessions: p('DELETE FROM sessions WHERE player_id = ? AND token != ?'),
      playerByToken: p(`SELECT pl.id, pl.username, pl.team FROM sessions s JOIN players pl ON pl.id = s.player_id WHERE s.token = ?`),
      authRow: p('SELECT id, username, team, password_hash FROM players WHERE username = ?'),
      passwordById: p('SELECT password_hash FROM players WHERE id = ?'),
      setPassword: p('UPDATE players SET password_hash = ? WHERE id = ?'),
      setTeam: p('UPDATE players SET team = ? WHERE id = ?'),
      teamSizes: p('SELECT team, COUNT(*) AS n FROM players GROUP BY team'),
      playerByName: p('SELECT id, username, team FROM players WHERE username = ?'),
      playerById: p('SELECT id, username, team FROM players WHERE id = ?'),
      createdAt: p('SELECT created_at FROM players WHERE id = ?'),
      rename: p('UPDATE players SET username = ? WHERE id = ?'),
      formerHolders: p('SELECT player_id AS id, name, barred FROM former_names WHERE name = ? ORDER BY rowid DESC'),
      nameBarred: p('SELECT 1 FROM former_names WHERE name = ? AND barred = 1 AND player_id IS NOT ? LIMIT 1'),
      unbarName: p('DELETE FROM former_names WHERE player_id = ? AND name = ? AND barred = 1'),
      formerNames: p(`SELECT name, MAX(rowid) FROM former_names
                      WHERE player_id = ? AND name <> (SELECT username FROM players WHERE id = player_id)
                      GROUP BY name ORDER BY 2 DESC`),
      nameChange: p(`SELECT changed_at AS at FROM former_names WHERE player_id = ? AND barred = 0
                     ORDER BY rowid DESC LIMIT 1 OFFSET ?`),
      oldNames: p(`SELECT rowid AS change, name FROM former_names WHERE player_id = ? AND barred = 0
                   ORDER BY rowid DESC LIMIT -1 OFFSET ?`),
      addFormerName: p('INSERT INTO former_names (player_id, name, changed_at, barred) VALUES (?, ?, ?, ?)'),
      dropFormerName: p('DELETE FROM former_names WHERE rowid = ?'),
      lockName: p('INSERT OR REPLACE INTO name_locks (player_id, at) VALUES (?, ?)'),
      unlockName: p('DELETE FROM name_locks WHERE player_id = ?'),
      nameLocked: p('SELECT 1 FROM name_locks WHERE player_id = ?'),
      addReport: p(`INSERT INTO reports (player_id, reporter_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT (player_id, reporter_id) DO UPDATE SET reason = excluded.reason, note = excluded.note,
                      created_at = excluded.created_at`),
      reports: p(`SELECT p.id, p.username AS player, p.team, q.username AS reporter, r.reason, r.note, r.created_at AS at
                  FROM reports r JOIN players p ON p.id = r.player_id JOIN players q ON q.id = r.reporter_id
                  ORDER BY r.created_at DESC LIMIT ?`),
      dropReports: p('DELETE FROM reports WHERE player_id = ?'),
      reportsAfter: p(`SELECT p.id, p.username AS player, p.team, q.username AS reporter, r.reason, r.note, r.created_at AS at
                       FROM reports r JOIN players p ON p.id = r.player_id JOIN players q ON q.id = r.reporter_id
                       WHERE r.created_at > ? ORDER BY r.created_at`),
      reported: p('SELECT COUNT(DISTINCT player_id) AS n FROM reports'),
      state: p('SELECT value FROM game_state WHERE key = ?'),
      setState: p('INSERT INTO game_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
      joinedAfter: p('SELECT username, team FROM players WHERE created_at > ? ORDER BY id'),
      newcomers: p(`SELECT COUNT(*) AS joined, COALESCE(SUM(painted >= 10), 0) AS drew, COALESCE(SUM(loops > 0), 0) AS looped,
                      COALESCE(SUM(days > 1), 0) AS back, COALESCE(SUM(saved), 0) AS saved FROM (
                      SELECT (SELECT value FROM progress WHERE player_id = pl.id AND stat = 'painted') AS painted,
                        (SELECT value FROM progress WHERE player_id = pl.id AND stat = 'loops') AS loops,
                        (SELECT value FROM progress WHERE player_id = pl.id AND stat = 'days') AS days,
                        password_hash IS NOT NULL OR EXISTS (SELECT 1 FROM logins WHERE player_id = pl.id)
                          OR EXISTS (SELECT 1 FROM emails WHERE player_id = pl.id) AS saved
                      FROM players pl WHERE created_at > ?)`),
      painted: p(`SELECT g.player_id AS id, pl.username, pl.team, g.value AS ever, MAX(0, g.value - COALESCE(w.painted, 0)) AS n
                  FROM progress g JOIN players pl ON pl.id = g.player_id LEFT JOIN week_start w ON w.player_id = g.player_id
                  WHERE g.stat = 'painted' ORDER BY n DESC, pl.username`),
      clearWeek: p('DELETE FROM week_start'),
      startWeek: p('INSERT INTO week_start (player_id, painted) SELECT id, ? FROM players WHERE id = ?'),
      emailOf: p('SELECT email FROM emails WHERE player_id = ?'),
      playerByEmail: p('SELECT pl.id, pl.username, pl.team, e.lang FROM emails e JOIN players pl ON pl.id = e.player_id WHERE e.email = ?'),
      setEmail: p(`INSERT INTO emails (player_id, email, confirmed_at, lang) VALUES (?, ?, ?, ?)
                   ON CONFLICT (player_id) DO UPDATE SET email = excluded.email, confirmed_at = excluded.confirmed_at, lang = excluded.lang`),
      emailLang: p('UPDATE emails SET lang = ?1 WHERE player_id = ?2 AND lang <> ?1'),
      removeEmail: p('DELETE FROM emails WHERE player_id = ?'),
      loginsOf: p('SELECT provider FROM logins WHERE player_id = ? ORDER BY provider'),
      playerByLogin: p('SELECT pl.id, pl.username, pl.team FROM logins l JOIN players pl ON pl.id = l.player_id WHERE l.provider = ? AND l.subject = ?'),
      addLogin: p('INSERT INTO logins (provider, subject, player_id, created_at) VALUES (?, ?, ?, ?)'),
      removeLogin: p('DELETE FROM logins WHERE player_id = ? AND provider = ?'),
      appleTokens: p('SELECT client_id AS clientId, token FROM apple_tokens WHERE player_id = ?'),
      setAppleToken: p(`INSERT INTO apple_tokens (player_id, subject, client_id, token) VALUES (?, ?, ?, ?)
                        ON CONFLICT (player_id, subject) DO UPDATE SET client_id = excluded.client_id, token = excluded.token`),
      dropAppleTokens: p('DELETE FROM apple_tokens WHERE player_id = ?'),
      addLink: p('INSERT INTO email_links (token, player_id, kind, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'),
      dropLinks: p('DELETE FROM email_links WHERE player_id = ? AND kind = ?'),
      dropOldLinks: p('DELETE FROM email_links WHERE expires_at < ?'),
      link: p('SELECT player_id, kind, email, expires_at FROM email_links WHERE token = ?'),
      dropLink: p('DELETE FROM email_links WHERE token = ?'),
      pendingEmail: p(`SELECT email FROM email_links WHERE player_id = ? AND kind = 'confirm' AND expires_at > ?
                       ORDER BY created_at DESC LIMIT 1`),
      newsReaders: p(`SELECT COUNT(*) AS n FROM emails e LEFT JOIN news_links l ON l.player_id = e.player_id
                      WHERE l.stopped_at IS NULL`),
      nextNewsReader: p(`SELECT pl.id, pl.username, pl.team, e.email, e.lang FROM emails e JOIN players pl ON pl.id = e.player_id
                         LEFT JOIN news_links l ON l.player_id = e.player_id
                         WHERE e.player_id > ? AND e.player_id <= ? AND l.stopped_at IS NULL ORDER BY e.player_id LIMIT 1`),
      addNewsLink: p('INSERT INTO news_links (player_id, token) VALUES (?, ?) ON CONFLICT (player_id) DO NOTHING'),
      newsLink: p('SELECT token FROM news_links WHERE player_id = ?'),
      newsStopped: p('SELECT stopped_at FROM news_links WHERE token = ?'),
      stopNews: p('UPDATE news_links SET stopped_at = ? WHERE token = ?'),
      saveTrip: p('INSERT OR REPLACE INTO trips (player_id, over, trip, at, meters, shape) VALUES (?, ?, ?, ?, ?, ?)'),
      endTrip: p('UPDATE OR REPLACE trips SET over = 1, at = ? WHERE player_id = ? AND over = 0'),
      trips: p('SELECT over, trip, at, meters, shape FROM trips WHERE player_id = ?'),
      dropOldTrips: p('DELETE FROM trips WHERE at < CASE over WHEN 0 THEN ? ELSE ? END'),
      saveLoop: p('INSERT OR REPLACE INTO trip_loops (id, player_id, trip, data) VALUES (?, ?, ?, ?)'),
      tripLoops: p('SELECT data FROM trip_loops WHERE player_id = ? AND trip = ? ORDER BY id'),
      dropLoops: p('DELETE FROM trip_loops WHERE player_id = ? AND trip = ? AND id < ?'),
      dropOldLoops: p(`DELETE FROM trip_loops
                       WHERE NOT EXISTS (SELECT 1 FROM trips t WHERE t.player_id = trip_loops.player_id AND t.trip = trip_loops.trip)`),
      deleteAllSessions: p('DELETE FROM sessions WHERE player_id = ?'),
      owned: p('SELECT owned FROM ownership WHERE player_id = ?'),
      rank: p('SELECT COUNT(*) + 1 AS r FROM ownership WHERE owned > ?'),
      top: p(`SELECT pl.id, pl.username, pl.team, o.owned AS value FROM ownership o JOIN players pl ON pl.id = o.player_id
              WHERE o.owned > 0 ORDER BY o.owned DESC, pl.id ASC LIMIT ?`),
      teamTotals: p(`SELECT pl.team, SUM(o.owned) AS n FROM ownership o JOIN players pl ON pl.id = o.player_id GROUP BY pl.team`),
      firstPlayers: p('SELECT id, username, team, 0 AS value FROM players ORDER BY id LIMIT ?'),
      playerCount: p('SELECT COUNT(*) AS n FROM players'),
      newestPlayer: p('SELECT MAX(id) AS id FROM players'),
      playersAfter: p('SELECT id, username, team FROM players WHERE id > ? ORDER BY id'),
      newestPlayers: p(`SELECT pl.username, pl.team, COALESCE(o.owned, 0) AS owned, pl.created_at AS joined
                        FROM players pl LEFT JOIN ownership o ON o.player_id = pl.id ORDER BY pl.id DESC LIMIT ?`),
      addDevice: p('INSERT OR REPLACE INTO push_devices (session, device, player_id, zone, created_at, kinds, lang) VALUES (?, ?, ?, ?, ?, ?, ?)'),
      deviceLang: p('UPDATE push_devices SET lang = ?1 WHERE session = ?2 AND lang <> ?1'),
      devices: p("SELECT device, zone, lang FROM push_devices WHERE player_id = ? AND ' ' || kinds || ' ' LIKE ? ORDER BY created_at DESC"),
      dropDevice: p('DELETE FROM push_devices WHERE device = ?'),
      dropSessionDevice: p('DELETE FROM push_devices WHERE session = ?'),
      sessionDevice: p('SELECT device FROM push_devices WHERE session = ?'),
      hasDevice: p("SELECT 1 FROM push_devices WHERE player_id = ? AND ' ' || kinds || ' ' LIKE ? LIMIT 1"),
      // Streaks of two days or more, still going on `last_day` or later, of players with a phone that
      // wants to be reminded of them.
      streaksToRemind: p(`SELECT player_id AS id, last_day - first_day + 1 AS days, last_day AS last, reminded FROM streaks s
                          WHERE last_day > first_day AND last_day >= ? AND EXISTS
                            (SELECT 1 FROM push_devices d WHERE d.player_id = s.player_id AND ' ' || d.kinds || ' ' LIKE '% streak %')`),
      setReminded: p('UPDATE streaks SET reminded = ? WHERE player_id = ?'),
      addLoss: p(`INSERT INTO losses (player_id, team, n, since, last_at, x, y, piece) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT (player_id, team) DO UPDATE SET n = n + excluded.n,
                    since = CASE WHEN excluded.last_at - last_at > ? THEN excluded.since ELSE min(since, excluded.since) END,
                    last_at = max(last_at, excluded.last_at),
                    x = CASE WHEN excluded.piece > piece THEN excluded.x ELSE x END,
                    y = CASE WHEN excluded.piece > piece THEN excluded.y ELSE y END,
                    piece = max(piece, excluded.piece)`),
      losers: p('SELECT DISTINCT player_id FROM losses'),
      losses: p('SELECT team, n, since, last_at, x, y, piece FROM losses WHERE player_id = ?'),
      clearLosses: p('DELETE FROM losses WHERE player_id = ?1 AND team = COALESCE(?2, team)'),
      addFriendLoss: p(`INSERT INTO friend_losses (player_id, friend_id, team, n, last_at) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT (player_id, friend_id, team) DO UPDATE SET n = n + excluded.n, last_at = max(last_at, excluded.last_at)`),
      friendLosses: p('SELECT friend_id AS id, team, n, last_at FROM friend_losses WHERE player_id = ?'),
      clearFriendLosses: p('DELETE FROM friend_losses WHERE player_id = ?1 AND team = COALESCE(?2, team)'),
      keepLost: p(`INSERT INTO lost_pixels (player_id, taker_id, team, loop, data) SELECT ?1, ?2, ?3, ?4, ?5
                   WHERE (SELECT COALESCE(SUM(LENGTH(data) + 8), 0) FROM lost_pixels WHERE player_id = ?1 AND alert IS NULL) < ?6`),
      lostPixels: p('SELECT team, loop, data FROM lost_pixels WHERE player_id = ? AND alert = ? ORDER BY id'),
      lostTold: p('UPDATE lost_pixels SET alert = ? WHERE player_id = ? AND team = ? AND alert IS ?'),
      dropLost: p('DELETE FROM lost_pixels WHERE player_id = ? AND alert < ?'),
      clearLost: p('DELETE FROM lost_pixels WHERE player_id = ?1 AND team = COALESCE(?2, team) AND alert IS NULL'),
      saveAlert: p('INSERT OR REPLACE INTO alerts (player_id, at, taken, x, y, friends) VALUES (?, ?, ?, ?, ?, ?)'),
      dropAlert: p('DELETE FROM alerts WHERE player_id = ?'),
      lastAlert: p('SELECT at, taken, friends, x, y FROM alerts WHERE player_id = ?'),
      addOwned: p(`INSERT INTO ownership (player_id, owned) VALUES (?, ?)
                   ON CONFLICT (player_id) DO UPDATE SET owned = owned + excluded.owned`),
      // (Losing pixels: only players who hold some, and still have an account.)
      takeOwned: p('UPDATE ownership SET owned = owned - ? WHERE player_id = ?'),
      dropBlock: p('DELETE FROM blocks WHERE id = ?'),
      heldTilesOf: p('SELECT DISTINCT tile FROM held WHERE player_id = ?'),
      block: p('SELECT data FROM blocks WHERE id = ?'),
      putBlock: p('INSERT OR REPLACE INTO blocks (id, n, sx, sy, last_team, last_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)'),
      blocks: p('SELECT id, n, sx, sy, last_team, last_at, data FROM blocks WHERE id BETWEEN ? AND ?'),
      blockSummaries: p('SELECT id, n, sx, sy, last_team, last_at FROM blocks WHERE id BETWEEN ? AND ?'),
      // Pixels drawn per map tile at some level (blocks are 2^? tiles across), from the blocks.
      blockTiles: p(`SELECT (id % ${BLOCK_ROW}) >> ? AS tx, (id / ${BLOCK_ROW}) >> ? AS ty, SUM(n) AS n FROM blocks GROUP BY tx, ty`),
      heldAdd: p(`INSERT INTO held (tile, player_id, hour, n) VALUES (?, ?, ?, ?)
                  ON CONFLICT (tile, player_id, hour) DO UPDATE SET n = n + excluded.n`),
      heldTake: p('UPDATE held SET n = n - ? WHERE tile = ? AND player_id = ? AND hour = ?'),
      heldDropEmpty: p('DELETE FROM held WHERE tile = ? AND player_id = ? AND n <= 0'),
      heldCompact: p(`INSERT INTO held (tile, player_id, hour, n)
                        SELECT tile, player_id, 0, SUM(n) FROM held WHERE hour > 0 AND hour < ? GROUP BY tile, player_id
                      ON CONFLICT (tile, player_id, hour) DO UPDATE SET n = n + excluded.n`),
      heldCompacted: p('DELETE FROM held WHERE hour > 0 AND hour < ?'),
      insertStroke: p('INSERT INTO strokes (chunk, player_id, team, kind, t, data) VALUES (?, ?, ?, ?, ?, ?)'),
      updateStroke: p('UPDATE strokes SET data = ? WHERE id = ?'),
      strokesIn: p(`SELECT chunk, team, kind, t, data FROM strokes
                    WHERE chunk IN (SELECT value FROM json_each(?)) ORDER BY id DESC`),
      strokesAfter: p('SELECT id, chunk, team, kind, t, data FROM strokes WHERE id > ? ORDER BY id LIMIT ?'),
      strokesInChunks: p(`SELECT id, chunk, team, kind, t, data FROM strokes
                          WHERE (chunk, id) > (?, ?) AND chunk <= ? ORDER BY chunk, id LIMIT ?`),
      hoodsAt: p(`SELECT * FROM neighbourhoods WHERE west <= ? AND east >= ? AND south <= ? AND north >= ?`),
      hoodsIn: p(`SELECT * FROM neighbourhoods WHERE east >= ? AND west <= ? AND north >= ? AND south <= ?`),
      upsertHood: p(`INSERT INTO neighbourhoods (id, name, kind, area, west, south, east, north, rings, fetched_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, area = excluded.area,
                       west = excluded.west, south = excluded.south, east = excluded.east, north = excluded.north,
                       rings = excluded.rings, fetched_at = excluded.fetched_at`),
      coverage: p('SELECT fetched_at FROM hood_coverage WHERE tile = ?'),
      setCoverage: p('INSERT OR REPLACE INTO hood_coverage (tile, fetched_at) VALUES (?, ?)'),
      // Leaderboards for a time frame and/or a city or country: pixels held right now, counting
      // only those drawn since an hour (0 = all time).
      boardWorld: p(`SELECT pl.id, pl.username, pl.team, c.value FROM (
                       SELECT player_id, SUM(n) AS value FROM held WHERE hour >= ? GROUP BY player_id
                     ) c JOIN players pl ON pl.id = c.player_id WHERE c.value > 0 ORDER BY c.value DESC, pl.username`),
      boardCity: p(`SELECT pl.id, pl.username, pl.team, c.value FROM (
                      SELECT h.player_id, SUM(h.n) AS value FROM place_tiles t JOIN held h ON h.tile = t.tile
                      WHERE t.city = ? AND h.hour >= ? GROUP BY h.player_id
                    ) c JOIN players pl ON pl.id = c.player_id WHERE c.value > 0 ORDER BY c.value DESC, pl.username`),
      boardCountry: p(`SELECT pl.id, pl.username, pl.team, c.value FROM (
                         SELECT h.player_id, SUM(h.n) AS value FROM place_tiles t JOIN held h ON h.tile = t.tile
                         WHERE t.country = ? AND h.hour >= ? GROUP BY h.player_id
                       ) c JOIN players pl ON pl.id = c.player_id WHERE c.value > 0 ORDER BY c.value DESC, pl.username`),
      areaId: p(`INSERT INTO areas (kind, key, name) VALUES (?, ?, ?)
                 ON CONFLICT (key) DO UPDATE SET name = excluded.name RETURNING id`),
      areaName: p('SELECT name FROM areas WHERE id = ?'),
      placeTile: p('SELECT city, country, fetched_at FROM place_tiles WHERE tile = ?'),
      setPlaceTile: p('INSERT OR REPLACE INTO place_tiles (tile, city, country, fetched_at) VALUES (?, ?, ?, ?)'),
      placeTileKeys: p('SELECT tile FROM place_tiles'),
      unplacedTiles: p(`SELECT DISTINCT h.tile FROM held h
                        WHERE NOT EXISTS (SELECT 1 FROM place_tiles t WHERE t.tile = h.tile) LIMIT ?`),
      areaById: p('SELECT id, kind, key, name FROM areas WHERE id = ?'),
      areaByKey: p('SELECT id, kind, key, name FROM areas WHERE key = ?'),
      hoodById: p('SELECT * FROM neighbourhoods WHERE id = ?'),
      saveShape: p(`INSERT OR REPLACE INTO area_shapes (id, osm, west, south, east, north, geometry, fetched_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
      shape: p('SELECT id, osm, west, south, east, north, geometry, fetched_at FROM area_shapes WHERE id = ?'),
      shapesIn: p(`SELECT s.id, a.name, s.west, s.south, s.east, s.north, s.geometry FROM area_shapes s JOIN areas a ON a.id = s.id
                   WHERE s.geometry IS NOT NULL AND s.east >= ? AND s.west <= ? AND s.north >= ? AND s.south <= ? LIMIT ?`),
      citiesWithoutShape: p(`SELECT a.id, MIN(t.tile) AS tile FROM areas a JOIN place_tiles t ON t.city = a.id
                             WHERE a.kind = 'city' AND NOT EXISTS (SELECT 1 FROM area_shapes s WHERE s.id = a.id)
                             GROUP BY a.id LIMIT ?`),
      progress: p('SELECT stat, value FROM progress WHERE player_id = ?'),
      progressOf: p('SELECT player_id AS id, stat, value FROM progress WHERE player_id IN (SELECT value FROM json_each(?))'),
      addStat: p(`INSERT INTO progress (player_id, stat, value) VALUES (?, ?, ?)
                  ON CONFLICT (player_id, stat) DO UPDATE SET value = value + excluded.value`),
      // The most pixels a player has held at once.
      bestOwned: p(`INSERT INTO progress (player_id, stat, value)
                      SELECT ?, 'owned', COALESCE(MAX(owned), 0) FROM ownership WHERE player_id = ?
                    ON CONFLICT (player_id, stat) DO UPDATE SET value = MAX(value, excluded.value)`),
      addInvite: p('INSERT INTO invites (player_id, inviter_id, created_at) VALUES (?, ?, ?)'),
      inviteOf: p('SELECT inviter_id AS inviter, counted FROM invites WHERE player_id = ?'),
      invited: p(`SELECT pl.username, pl.team, i.counted FROM invites i JOIN players pl ON pl.id = i.player_id
                  WHERE i.inviter_id = ? ORDER BY i.created_at DESC, i.player_id DESC LIMIT 100`),
      friendship: p('SELECT player_id AS by, friend_id AS "to", state, at FROM friends WHERE player_id = ? AND friend_id = ?'),
      setFriendship: p('INSERT OR REPLACE INTO friends (player_id, friend_id, state, at, told) VALUES (?, ?, ?, ?, ?)'),
      dropFriendship: p('DELETE FROM friends WHERE player_id = ? AND friend_id = ?'),
      friendships: p('SELECT player_id AS by, friend_id AS "to", state, at FROM friends WHERE player_id = ?1 OR friend_id = ?1 ORDER BY at DESC'),
      friendsToTell: p("SELECT player_id AS by, friend_id AS \"to\", state, at FROM friends WHERE told = 0 AND state IN ('asked', 'friends') ORDER BY at"),
      findable: p('SELECT 1 FROM findable WHERE player_id = ?'),
      setFindable: p('INSERT OR IGNORE INTO findable (player_id, at) VALUES (?, ?)'),
      dropFindable: p('DELETE FROM findable WHERE player_id = ?'),
      toBeFound: p(`SELECT f.player_id AS id, e.email FROM findable f JOIN emails e ON e.player_id = f.player_id
                    WHERE f.player_id <> ?1 AND NOT EXISTS (SELECT 1 FROM friends WHERE player_id = ?1 AND friend_id = f.player_id)
                      AND NOT EXISTS (SELECT 1 FROM friends WHERE player_id = f.player_id AND friend_id = ?1)`),
      friendTold: p('UPDATE friends SET told = 1 WHERE player_id = ? AND friend_id = ? AND state = ? AND at = ?'),
      playersIn: p(`SELECT pl.id, pl.username, pl.team, COALESCE(o.owned, 0) AS value FROM players pl
                    LEFT JOIN ownership o ON o.player_id = pl.id WHERE pl.id IN (SELECT value FROM json_each(?))
                    ORDER BY value DESC, pl.username`),
      countInvite: p(`UPDATE invites SET counted = 1 WHERE player_id = ? AND counted = 0 AND ? <=
                        (SELECT value FROM progress WHERE player_id = invites.player_id AND stat = 'painted')
                      RETURNING inviter_id AS inviter`),
      addDay: p("INSERT OR IGNORE INTO progress_marks (player_id, kind, mark) VALUES (?, 'days', ?)"),
      streak: p('SELECT first_day AS first, last_day AS last FROM streaks WHERE player_id = ?'),
      setStreak: p(`INSERT INTO streaks (player_id, first_day, last_day) VALUES (?, ?, ?)
                    ON CONFLICT (player_id) DO UPDATE SET first_day = excluded.first_day, last_day = excluded.last_day`),
      bestStreak: p(`INSERT INTO progress (player_id, stat, value) VALUES (?, 'streak', ?)
                     ON CONFLICT (player_id, stat) DO UPDATE SET value = MAX(value, excluded.value)`),
      teamOf: p('SELECT team FROM players WHERE id = ?'),
      // Pixels per team in every city / country (for coloring areas by the team that holds the most).
      cityTeams: p(`SELECT t.city AS id, pl.team, SUM(h.n) AS n
                    FROM held h JOIN place_tiles t ON t.tile = h.tile JOIN players pl ON pl.id = h.player_id
                    WHERE t.city > 0 AND h.hour >= ? GROUP BY t.city, pl.team`),
      countryTeams: p(`SELECT a.key AS id, pl.team, SUM(h.n) AS n
                       FROM held h JOIN place_tiles t ON t.tile = h.tile JOIN areas a ON a.id = t.country
                         JOIN players pl ON pl.id = h.player_id
                       WHERE t.country > 0 AND h.hour >= ? GROUP BY t.country, pl.team`),
    };
  }

  /** Creates the schema, or upgrades an older database (see SCHEMA_VERSION). */
  private migrate() {
    const versionNow = () => (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    const hasTable = (name: string) => !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
    const before = versionNow();
    if (before > SCHEMA_VERSION) {
      throw new Error(`This database was made by a newer version of Paper.irl (schema ${before}). Update the game.`);
    }
    // An older game is about to be erased, or its pixels converted: keep a copy of it first.
    if (before < 4 && hasTable('players')) {
      this.saveCopy('before-four-teams', 'the game starts afresh with four teams; the old game is saved in');
    } else if (before === 4 && hasTable('pixels')) {
      this.saveCopy('before-blocks', 'the map is being converted to a more compact format; a copy of it as it was is saved in');
    }
    // A map reset is due (see MAP_RESET). Databases older than this version have nothing to clear.
    const mapResetDone = () =>
      hasTable('game_state')
        ? ((this.db.prepare("SELECT value FROM game_state WHERE key = 'map_reset'").get() as { value: number } | undefined)?.value ?? 0)
        : 0;
    // The copy is marked as reset already, so putting it back in place brings the old map back
    // rather than clearing it again.
    const backedUp =
      before === SCHEMA_VERSION && mapResetDone() < MAP_RESET
        ? this.saveCopy(`before-map-reset-${MAP_RESET}`, 'the map is being cleared; a copy of it as it was is saved in', (copy) =>
            copy.exec(`CREATE TABLE IF NOT EXISTS game_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL) WITHOUT ROWID;
                       INSERT OR REPLACE INTO game_state (key, value) VALUES ('map_reset', ${MAP_RESET});`),
          )
        : true;
    let converted = false;
    let cleared = false;
    // Foreign-key checks are off while tables are swapped (SQLite's advice for schema changes; it
    // only works outside a transaction) and back on afterwards.
    this.db.exec('PRAGMA foreign_keys = OFF');
    // IMMEDIATE takes the write lock before the version is read, so two servers starting at the same
    // moment cannot both run an upgrade: the second waits, then sees the database is up to date.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const version = versionNow();
      if (version > SCHEMA_VERSION) {
        throw new Error(`This database was made by a newer version of Paper.irl (schema ${version}). Update the game.`);
      }
      if (version < 4 && hasTable('players')) this.resetGame(version);
      const noStreaks = !hasTable('streaks');
      const noFriends = !hasTable('friends');
      this.db.exec(SCHEMA + INDEXES);
      if (noStreaks) this.db.exec(STREAKS_FROM_DAYS);
      if (noFriends) this.db.exec(FRIENDS_FROM_INVITES);
      // (Added since these tables were made, which an earlier version of the server doesn't mind.)
      for (const [table, column, otherwise] of [['push_devices', 'kinds', 'land'], ['push_devices', 'lang', 'en'], ['emails', 'lang', 'en'], ['alerts', 'friends', '[]']]) {
        const columns = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
        if (!columns.some((c) => c.name === column)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT NOT NULL DEFAULT '${otherwise}'`);
      }
      if (version === 4 && hasTable('pixels')) {
        this.q = this.prepareQueries();
        this.convertPixels();
        converted = true;
      }
      if (mapResetDone() < MAP_RESET) {
        if (version === SCHEMA_VERSION && !backedUp) {
          console.warn('[reset] the map was not cleared, as no copy of it could be saved; trying again at the next start');
        } else {
          if (version === SCHEMA_VERSION) {
            for (const t of MAP_TABLES) this.db.exec(`DELETE FROM ${t}`);
            cleared = true;
            console.log(`[reset] the map was cleared (reset ${MAP_RESET}); accounts and teams are kept`);
          }
          this.db
            .prepare("INSERT INTO game_state (key, value) VALUES ('map_reset', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
            .run(MAP_RESET);
        }
      }
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
    if (converted || cleared) {
      // Hand the space the old rows took back to the disk (the game works either way).
      try {
        this.db.exec('VACUUM');
      } catch (e) {
        console.warn(`[upgrade] could not shrink the database file: ${(e as Error).message}`);
      }
    }
  }

  /**
   * Upgrading from 4: every pixel goes into its block, the held counts are added up from them,
   * and each change in the history becomes part of a stroke. Then the old tables go.
   */
  private convertPixels() {
    type PixelRow = { x: number; y: number; team: Team; owner_id: number; updated_at: number };
    let current = -1;
    let block: BlockPixels | null = null;
    const pixels = this.db.prepare(
      `SELECT x, y, team, owner_id, updated_at FROM pixels ORDER BY y >> ${BLOCK_SHIFT}, x >> ${BLOCK_SHIFT}`,
    );
    for (const r of pixels.iterate() as Iterable<PixelRow>) {
      const id = blockId(r.x >> BLOCK_SHIFT, r.y >> BLOCK_SHIFT);
      if (id !== current) {
        if (block) this.putBlock(current, block);
        current = id;
        block = emptyBlock();
      }
      const code = TEAM_CODE[r.team];
      if (!code) continue;
      const i = pixelIndex(r.x, r.y);
      block!.team[i] = code;
      block!.owner[i] = r.owner_id;
      block!.minute[i] = Math.floor(r.updated_at / MINUTE);
    }
    if (block) this.putBlock(current, block);
    const ps = this.placeShift;
    this.db.exec(`
      INSERT INTO held (tile, player_id, hour, n)
        SELECT '${PLACE_TILE_LEVEL}:' || (x >> ${ps}) || ':' || (y >> ${ps}), owner_id, updated_at / ${HOUR}, COUNT(*)
        FROM pixels WHERE team IN (${TEAMS.map((t) => `'${t}'`).join(', ')}) GROUP BY 1, 2, 3;
    `);
    // The history, oldest first, a few thousand changes at a time.
    type EditRow = { x: number; y: number; team: Team; player_id: number; created_at: number };
    let batch = new Map<string, { player: number; team: number; cells: { x: number; y: number; t: number }[] }>();
    let size = 0;
    const flush = () => {
      for (const b of batch.values()) this.recordCells(b.player, b.team, b.cells);
      batch = new Map();
      size = 0;
    };
    for (const e of this.db.prepare('SELECT x, y, team, player_id, created_at FROM edits ORDER BY id').iterate() as Iterable<EditRow>) {
      const team = TEAM_CODE[e.team];
      if (!team) continue;
      const key = `${e.player_id}:${team}`;
      let b = batch.get(key);
      if (!b) batch.set(key, (b = { player: e.player_id, team, cells: [] }));
      b.cells.push({ x: e.x, y: e.y, t: e.created_at });
      if (++size >= 5000) flush();
    }
    flush();
    this.openStrokes.clear();
    this.db.exec('DROP TABLE pixels; DROP TABLE edits;');
  }

  /**
   * Upgrading from an older game (schema 0 to 3): accounts and signed-in devices are kept, the
   * players dealt out evenly to the four teams at random; everything drawn and earned is erased.
   */
  private resetGame(version: number) {
    const columns = (table: string) => (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    const playerCols = columns('players');
    const hasSessions = !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sessions'").get();
    this.db.exec(PLAYERS('players_new') + SESSIONS('sessions_new'));
    this.db.exec(`
      INSERT INTO players_new (id, username, password_hash, team, created_at)
        SELECT id, username, ${playerCols.includes('password_hash') ? 'password_hash' : 'NULL'}, ${DEAL_TEAMS_SQL}, created_at FROM players;
    `);
    // Devices stay signed in. Before version 2 tokens were stored as they are (in version 0, one per
    // player, on the player's row): only their hash is kept.
    const sessions = (
      hasSessions
        ? this.db.prepare('SELECT token, player_id, created_at FROM sessions').all()
        : playerCols.includes('token')
          ? this.db.prepare('SELECT token, id AS player_id, created_at FROM players WHERE token IS NOT NULL').all()
          : []
    ) as { token: string; player_id: number; created_at: number }[];
    const keep = this.db.prepare('INSERT OR IGNORE INTO sessions_new (token, player_id, created_at) VALUES (?, ?, ?)');
    for (const s of sessions) keep.run(version < 2 ? hashToken(s.token) : s.token, s.player_id, s.created_at);
    for (const t of ['sessions', 'players', ...OLD_GAME_TABLES]) this.db.exec(`DROP TABLE IF EXISTS ${t}`);
    this.db.exec('ALTER TABLE players_new RENAME TO players; ALTER TABLE sessions_new RENAME TO sessions;');
  }

  /**
   * Saves a copy of the database as it is, in "backups" next to it (once per `suffix`), then lets
   * `finish` change the copy. Returns whether there is a copy (true for a database in memory, which
   * has nothing to keep).
   */
  private saveCopy(suffix: string, saying: string, finish?: (copy: DatabaseSync) => void): boolean {
    if (this.path === ':memory:' || this.path === '') return true;
    const dir = join(dirname(this.path), 'backups');
    const file = join(dir, `${basename(this.path).replace(/\.db$/, '')}-${suffix}.db`);
    if (existsSync(file)) return true;
    const tmp = `${file}.tmp`;
    try {
      mkdirSync(dir, { recursive: true });
      rmSync(tmp, { force: true });
      this.db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
      if (finish) {
        const copy = new DatabaseSync(tmp);
        try {
          finish(copy);
        } finally {
          copy.close();
        }
      }
      renameSync(tmp, file); // only a whole copy gets the name
      console.log(`[upgrade] ${saying} ${file}`);
      return true;
    } catch (e) {
      rmSync(tmp, { force: true });
      console.warn(`[upgrade] could not save a copy of the database: ${(e as Error).message}`);
      return false;
    }
  }

  // ---------- accounts ----------
  /** The team a new player joins: the one with the fewest players (a random one of those if several tie), but not `except`. */
  smallestTeam(except?: Team): Team {
    const sizes = new Map<Team, number>(TEAMS.filter((t) => t !== except).map((t) => [t, 0]));
    for (const r of this.q.teamSizes.all() as { team: Team; n: number }[]) if (sizes.has(r.team)) sizes.set(r.team, r.n);
    const fewest = Math.min(...sizes.values());
    const smallest = [...sizes.keys()].filter((t) => sizes.get(t) === fewest);
    return smallest[Math.floor(Math.random() * smallest.length)];
  }

  /**
   * Creates a player on the smallest team, or on the team of the friend who invited them (`apart`: on
   * the smallest of the others), and a session for this device. With an already-hashed password, or
   * none for one who signs in with Google or Apple.
   */
  createPlayer(username: string, passwordHash: string | null, inviter?: Player, apart = false): Player & { token: string } {
    if (this.nameTaken(username)) throw new Error('UNIQUE: this username is taken');
    const team = inviter && !apart ? inviter.team : this.smallestTeam(inviter?.team);
    const res = this.q.insertPlayer.run(username, passwordHash, team, Date.now());
    const id = Number(res.lastInsertRowid);
    if (inviter) this.invited(id, inviter);
    return { id, username, team, token: this.createSession(id) };
  }

  playerCount(): number {
    return (this.q.playerCount.get() as { n: number }).n;
  }

  /** The number of the account made last (0: there are none). An account's number is never given again. */
  newestPlayer(): number {
    return (this.q.newestPlayer.get() as { id: number | null }).id ?? 0;
  }

  /** The players who made their accounts after that one, in the order they did. */
  playersAfter(id: number): Player[] {
    return this.q.playersAfter.all(id) as unknown as Player[];
  }

  // ---------- friends' invitations ----------
  /**
   * Someone who signed up without saying who invited them says so after all, and joins that friend's
   * team, or (`apart`) plays on another: the one they are on, or if that is their friend's, the
   * smallest of the others. Returns their team.
   */
  joinFriend(player: Player, inviter: Player, apart = false): Team {
    const team = !apart ? inviter.team : player.team !== inviter.team ? player.team : this.smallestTeam(inviter.team);
    this.invited(player.id, inviter);
    this.q.setTeam.run(team, player.id);
    return team;
  }

  /** A player has joined by this friend's invitation: that makes them friends, too. */
  private invited(playerId: number, inviter: Player) {
    this.q.addInvite.run(playerId, inviter.id, Date.now());
    if (this.friendship(playerId, inviter.id)?.state === 'blocked') return;
    this.q.dropFriendship.run(inviter.id, playerId);
    this.q.setFriendship.run(playerId, inviter.id, 'friends', Date.now(), 1);
  }

  /** The invitation a player joined by, if any (inviter null: that friend's account is gone). */
  inviteOf(playerId: number): { inviter: number | null; counted: boolean } | null {
    const r = this.q.inviteOf.get(playerId) as { inviter: number | null; counted: number } | undefined;
    return r ? { inviter: r.inviter, counted: !!r.counted } : null;
  }

  /** Who joined by a player's invitation, the newest first. */
  invitedBy(playerId: number): Invites['friends'] {
    return (this.q.invited.all(playerId) as { username: string; team: Team; counted: number }[]).map((r) => ({ ...r, counted: !!r.counted }));
  }

  // ---------- friends (see the friends table) ----------
  private friendship(by: number, to: number): Friendship | undefined {
    return this.q.friendship.get(by, to) as Friendship | undefined;
  }

  areFriends(a: number, b: number): boolean {
    return this.friendship(a, b)?.state === 'friends' || this.friendship(b, a)?.state === 'friends';
  }

  /**
   * A player asks another to be friends: 'friends' if they are now (the other one had asked them), or
   * have been, and else 'asked', also if that one won't hear of it. `news`: that is new.
   */
  askFriend(playerId: number, friendId: number, now = Date.now()): { state: 'asked' | 'friends'; news: boolean } {
    const mine = this.friendship(playerId, friendId);
    const theirs = this.friendship(friendId, playerId);
    if (mine?.state === 'friends' || theirs?.state === 'friends') return { state: 'friends', news: false };
    if (theirs?.state === 'asked' || theirs?.state === 'refused') {
      this.q.dropFriendship.run(playerId, friendId);
      this.q.setFriendship.run(friendId, playerId, 'friends', now, 0);
      return { state: 'friends', news: true };
    }
    // (They had blocked them: not any more, then.)
    if (theirs) this.q.dropFriendship.run(friendId, playerId);
    if (mine?.state === 'blocked') this.q.setFriendship.run(playerId, friendId, 'blocked', mine.at || now, 1);
    if (mine) return { state: 'asked', news: false };
    this.q.setFriendship.run(playerId, friendId, 'asked', now, 0);
    return { state: 'asked', news: true };
  }

  /**
   * Ends whatever there is between two players: they aren't friends any more, the player's request to the
   * other is taken back, and the other's to them is refused.
   */
  dropFriend(playerId: number, friendId: number) {
    const mine = this.friendship(playerId, friendId);
    const theirs = this.friendship(friendId, playerId);
    if (mine?.state === 'blocked') this.q.setFriendship.run(playerId, friendId, 'blocked', 0, 1);
    else if (mine) this.q.dropFriendship.run(playerId, friendId);
    if (theirs?.state === 'friends') this.q.dropFriendship.run(friendId, playerId);
    else if (theirs?.state === 'asked') this.q.setFriendship.run(friendId, playerId, 'refused', theirs.at, 1);
  }

  /** A player has blocked another: they aren't friends, and that one's requests don't reach them. Or not any more (a request made meanwhile then does). */
  blockFriend(playerId: number, friendId: number, on: boolean) {
    const theirs = this.friendship(friendId, playerId);
    if (on) {
      this.dropFriend(playerId, friendId);
      const asked = theirs && theirs.state !== 'friends' ? theirs.at : 0;
      this.q.setFriendship.run(friendId, playerId, 'blocked', asked, 1);
    } else if (theirs?.state === 'blocked') {
      if (theirs.at) this.q.setFriendship.run(friendId, playerId, 'asked', theirs.at, 1);
      else this.q.dropFriendship.run(friendId, playerId);
    }
  }

  /** A player's friends, who asks to be one, and who they have asked and hasn't said yes (the latest first). */
  friendsOf(playerId: number): { friends: number[]; asking: number[]; asked: number[] } {
    const all = this.q.friendships.all(playerId) as unknown as Friendship[];
    const sent = all.filter((f) => f.by === playerId);
    return {
      friends: all.filter((f) => f.state === 'friends').map((f) => (f.by === playerId ? f.to : f.by)),
      asking: all.filter((f) => f.to === playerId && f.state === 'asked').map((f) => f.by),
      asked: sent.filter((f) => f.state === 'asked' || f.state === 'refused' || (f.state === 'blocked' && f.at)).map((f) => f.to),
    };
  }

  /** Requests, and answers to them, that no alert has told of yet, the oldest first. */
  friendsToTell(): Friendship[] {
    return this.q.friendsToTell.all() as unknown as Friendship[];
  }

  /** Whoever is to hear of it has now, or won't (unless it has changed again). */
  friendTold(f: Friendship) {
    this.q.friendTold.run(f.by, f.to, f.state, f.at);
  }

  /** Whether a player looks for friends in their contacts, and can be found in others' (see the findable table). */
  isFindable(playerId: number): boolean {
    return !!this.q.findable.get(playerId);
  }
  setFindable(playerId: number, on: boolean) {
    if (on) this.q.setFindable.run(playerId, Date.now());
    else this.q.dropFindable.run(playerId);
  }
  /**
   * Who a player may find in their contacts, with their confirmed email. Nobody there is something between
   * already: friends, a request, one that was refused, or a block.
   */
  toBeFoundBy(playerId: number): { id: number; email: string }[] {
    return this.q.toBeFound.all(playerId) as { id: number; email: string }[];
  }

  /** These players with the pixels they hold, the most first. */
  playersWithPixels(ids: number[]): BoardRow[] {
    return this.q.playersIn.all(JSON.stringify(ids)) as unknown as BoardRow[];
  }

  /** Moves a player to another team (tests and maintenance; their pixels keep the color they have). */
  setTeam(playerId: number, team: Team) {
    this.q.setTeam.run(team, playerId);
  }

  /** Returns the new device token; only its hash is stored. */
  createSession(playerId: number): string {
    const token = newToken();
    this.q.insertSession.run(hashToken(token), playerId, Date.now());
    return token;
  }

  deleteSession(token: string) {
    this.q.deleteSession.run(hashToken(token));
  }

  /** Signs out every device of this player except the one holding `keepToken`. */
  deleteOtherSessions(playerId: number, keepToken: string) {
    this.q.deleteOtherSessions.run(playerId, hashToken(keepToken));
  }

  authRow(username: string) {
    return this.q.authRow.get(username) as (Player & { password_hash: string | null }) | undefined;
  }

  hasPassword(playerId: number) {
    return !!(this.q.passwordById.get(playerId) as { password_hash: string | null }).password_hash;
  }

  passwordHash(playerId: number) {
    return (this.q.passwordById.get(playerId) as { password_hash: string | null }).password_hash;
  }

  /**
   * Whether the login on their phone is the only way into a player's account: they have started playing
   * without signing in (see /api/start), so once that's gone, so is the account.
   */
  unsaved(playerId: number): boolean {
    return !this.hasPassword(playerId) && !this.loginsOf(playerId).length && !this.emailOf(playerId);
  }

  setPasswordHash(playerId: number, passwordHash: string) {
    this.q.setPassword.run(passwordHash, playerId);
  }

  playerByToken(token: string): Player | undefined {
    if (!token) return undefined;
    return this.q.playerByToken.get(hashToken(token)) as Player | undefined;
  }

  playerByTokenHash(tokenHash: string): Player | undefined {
    return this.q.playerByToken.get(tokenHash) as Player | undefined;
  }

  teamOf(playerId: number): Team | undefined {
    return (this.q.teamOf.get(playerId) as { team: Team } | undefined)?.team;
  }

  playerByName(username: string): Player | undefined {
    return this.q.playerByName.get(username) as Player | undefined;
  }

  playerById(id: number): Player | undefined {
    return this.q.playerById.get(id) as Player | undefined;
  }

  /**
   * The player who has a username, or if nobody does, the one who had it last, with the name to call
   * them by: the one asked for, as they wrote it (or their new one, if the owner took that away).
   * With a `key` (see PlayerStats.key), only the player it belongs to, whoever has the name by now.
   */
  playerByAnyName(username: string, key?: string): { player: Player; name: string } | undefined {
    const meant = (id: number) => key === undefined || key === this.playerKey(id);
    const now = this.playerByName(username);
    if (now && meant(now.id)) return { player: now, name: now.username };
    const holders = this.q.formerHolders.all(username) as { id: number; name: string; barred: number }[];
    const before = holders.find((h) => meant(h.id));
    const player = before && this.playerById(before.id);
    return player && { player, name: before.barred ? player.username : before.name };
  }

  /** The usernames a player had before (not the one they have), the latest first. */
  formerNames(playerId: number): string[] {
    return (this.q.formerNames.all(playerId) as { name: string }[]).map((r) => r.name);
  }

  /**
   * Whether a username can't be had by someone new, or by the player `by`: it's another's, or the owner
   * took it away from another. (One taken away from `by` is theirs to have again, once they can change
   * their name: see nameLocked.)
   */
  nameTaken(username: string, by?: number): boolean {
    const now = this.playerByName(username);
    return now ? now.id !== by : !!this.q.nameBarred.get(username, by ?? null);
  }

  /**
   * Gives a player another username (false: it is taken). Anyone can have the one they had. `byOwner`:
   * the game's owner changes it, and takes the old one away: nobody else can have that, and the player
   * can't change their name themselves then. Once they have that one again, it's a name like any other.
   */
  rename(playerId: number, username: string, byOwner = false): boolean {
    const was = this.playerById(playerId);
    if (!was || this.nameTaken(username, playerId)) return false;
    this.db.exec('BEGIN');
    try {
      this.q.rename.run(username, playerId);
      this.q.unbarName.run(playerId, username);
      this.q.addFormerName.run(playerId, was.username, Date.now(), byOwner ? 1 : 0);
      if (byOwner) this.q.lockName.run(playerId, Date.now());
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return true;
  }

  /** When a player changed their username the last time (`back`: that many times before it), if they did. */
  nameChangedAt(playerId: number, back = 0): number | undefined {
    return (this.q.nameChange.get(playerId, back) as { at: number } | undefined)?.at;
  }

  /**
   * Forgets the usernames a player had before, beyond the latest `most`. (Not ones in `keep`, in lower
   * case, nor ones the owner took away.)
   */
  forgetOldNames(playerId: number, most: number, keep: Set<string>) {
    for (const { change, name } of this.q.oldNames.all(playerId, most) as { change: number; name: string }[]) {
      if (!keep.has(name.toLowerCase())) this.q.dropFormerName.run(change);
    }
  }

  /** Whether a player can't change their username, as the game's owner changed it. */
  nameLocked(playerId: number): boolean {
    return !!this.q.nameLocked.get(playerId);
  }

  /** Lets a player change their username again, also back to one that was taken away from them (still nobody else's). */
  unlockName(playerId: number) {
    this.q.unlockName.run(playerId);
  }

  /** A player reported by another (again: the newer report replaces theirs). */
  report(playerId: number, reporterId: number, reason: ReportReason, note: string) {
    this.q.addReport.run(playerId, reporterId, reason, note, Date.now());
  }

  /** The newest reports, newest first. */
  reports(limit = 500): ReportRow[] {
    return this.q.reports.all(limit) as unknown as ReportRow[];
  }

  /** Forgets the reports about a player (looked at, and nothing to do). */
  dismissReports(playerId: number) {
    this.q.dropReports.run(playerId);
  }

  /** The reports made after a moment (ms), the oldest first. */
  reportsAfter(at: number): ReportRow[] {
    return this.q.reportsAfter.all(at) as unknown as ReportRow[];
  }

  /** How many players there are reports about. */
  reportedPlayers(): number {
    return (this.q.reported.get() as { n: number }).n;
  }

  // ---------- the owner's weekly summary (see ownerMail.ts) ----------
  /** One of the game's own settings (see game_state). */
  state(key: string): number | undefined {
    return (this.q.state.get(key) as { value: number } | undefined)?.value;
  }

  setState(key: string, value: number) {
    this.q.setState.run(key, Math.round(value));
  }

  /** The players who joined after a moment (ms), in the order they did. */
  joinedAfter(at: number) {
    return this.q.joinedAfter.all(at) as { username: string; team: Team }[];
  }

  /** How far the players who joined after a moment (ms) have got: how many of them did each of these. */
  newcomers(at: number) {
    return this.q.newcomers.get(at) as { joined: number; drew: number; looped: number; back: number; saved: number };
  }

  /** The pixels everyone has drawn, `ever` and since startWeek (`n`), the most of those first. */
  painted() {
    return this.q.painted.all() as { id: number; username: string; team: Team; ever: number; n: number }[];
  }

  /** A new week begins: what players draw in it is what they have more than this. */
  startWeek(painted: { id: number; ever: number }[]) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.q.clearWeek.run();
      for (const p of painted) this.q.startWeek.run(p.ever, p.id); // (not for an account deleted meanwhile)
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** When the account was made (ms; Infinity if there is no such account). */
  createdAt(id: number): number {
    return (this.q.createdAt.get(id) as { created_at: number } | undefined)?.created_at ?? Infinity;
  }

  /** Signs out every device of this player. */
  deleteAllSessions(playerId: number) {
    this.q.deleteAllSessions.run(playerId);
  }

  // ---------- email and other sign-ins ----------
  /** The player's confirmed email address, if any. */
  emailOf(playerId: number): string | null {
    return (this.q.emailOf.get(playerId) as { email: string } | undefined)?.email ?? null;
  }

  /** The player with this confirmed email address (any letter case). */
  playerByEmail(email: string): (Player & { lang: Lang }) | undefined {
    return this.q.playerByEmail.get(email) as (Player & { lang: Lang }) | undefined;
  }

  /** Sets the player's confirmed email (false if another player has it), and the language to write to it in. */
  setEmail(playerId: number, email: string, lang: Lang = 'en'): boolean {
    const owner = this.playerByEmail(email);
    if (owner && owner.id !== playerId) return false;
    this.q.setEmail.run(playerId, email, Date.now(), lang);
    return true;
  }

  /** The language a player has the game in now (on this login's phone): news by email and alerts there come in it too. */
  speaks(playerId: number, token: string, lang: Lang) {
    this.q.emailLang.run(lang, playerId);
    this.q.deviceLang.run(lang, hashToken(token));
  }

  removeEmail(playerId: number) {
    this.q.removeEmail.run(playerId);
    this.q.dropLinks.run(playerId, 'confirm');
  }

  // ---------- news by email (see newsMail.ts) ----------
  /** How many players get it: those with a confirmed email who haven't stopped it. */
  newsReaders(): number {
    return (this.q.newsReaders.get() as { n: number }).n;
  }

  /** The first of them after player number `after`, up to `upTo`. */
  nextNewsReader(after: number, upTo: number) {
    return this.q.nextNewsReader.get(after, upTo) as { id: number; username: string; team: Team; email: string; lang: Lang } | undefined;
  }

  /** The secret in the link that stops a player's news. */
  newsLink(playerId: number): string {
    this.q.addNewsLink.run(playerId, newToken());
    return (this.q.newsLink.get(playerId) as { token: string }).token;
  }

  /** Whether the player with this link has stopped it (null: there is no such link). */
  newsStopped(token: string): boolean | null {
    const link = this.q.newsStopped.get(token) as { stopped_at: number | null } | undefined;
    return link ? link.stopped_at !== null : null;
  }

  /** Stops the news of the player with this link, or lets it come again: whether there is one. */
  stopNews(token: string, stop: boolean): boolean {
    return this.q.stopNews.run(stop ? Date.now() : null, token).changes > 0;
  }

  /** Which of Google and Apple the player can sign in with. */
  loginsOf(playerId: number): LoginProvider[] {
    return (this.q.loginsOf.all(playerId) as { provider: LoginProvider }[]).map((r) => r.provider);
  }

  /** The player a Google or Apple account opens. */
  playerByLogin(provider: LoginProvider, subject: string): Player | undefined {
    return this.q.playerByLogin.get(provider, subject) as Player | undefined;
  }

  /** Lets a Google or Apple account open this player's account (false if it opens another one). */
  addLogin(provider: LoginProvider, subject: string, playerId: number): boolean {
    const owner = this.playerByLogin(provider, subject);
    if (owner) return owner.id === playerId;
    this.q.addLogin.run(provider, subject, playerId, Date.now());
    return true;
  }

  removeLogin(playerId: number, provider: LoginProvider) {
    this.q.removeLogin.run(playerId, provider);
    if (provider === 'apple') this.q.dropAppleTokens.run(playerId);
  }

  /** Apple's tokens for ending this player's connection with Apple (see apple.ts). */
  appleTokens(playerId: number): { clientId: string; token: string }[] {
    return this.q.appleTokens.all(playerId) as { clientId: string; token: string }[];
  }

  setAppleToken(playerId: number, subject: string, clientId: string, token: string) {
    this.q.setAppleToken.run(playerId, subject, clientId, token);
  }

  /**
   * A new link to send by email (its secret: only the hash is stored), replacing the player's
   * earlier ones of this kind. Expired links are tidied away meanwhile.
   */
  createEmailLink(playerId: number, kind: EmailLinkKind, email: string, ttlMs: number): string {
    const now = Date.now();
    const token = newToken();
    this.q.dropOldLinks.run(now);
    this.q.dropLinks.run(playerId, kind);
    this.q.addLink.run(hashToken(token), playerId, kind, email, now, now + ttlMs);
    return token;
  }

  /** Uses up a link sent by email: whose it is and for which address (null: unknown, used or expired). */
  useEmailLink(token: string, kind: EmailLinkKind): { playerId: number; email: string } | null {
    if (!token) return null;
    const hash = hashToken(token);
    const row = this.q.link.get(hash) as { player_id: number; kind: EmailLinkKind; email: string; expires_at: number } | undefined;
    if (!row || row.kind !== kind) return null;
    this.q.dropLink.run(hash);
    return row.expires_at > Date.now() ? { playerId: row.player_id, email: row.email } : null;
  }

  /** An address the player has been sent a confirmation link for, not yet confirmed. */
  pendingEmail(playerId: number): string | null {
    return (this.q.pendingEmail.get(playerId, Date.now()) as { email: string } | undefined)?.email ?? null;
  }

  /** Forgets the player's unconfirmed address. */
  cancelPendingEmail(playerId: number) {
    this.q.dropLinks.run(playerId, 'confirm');
  }

  // ---------- alerts (see server/alerts.ts) ----------
  /**
   * This login's phone gets alerts about `kinds` (and nothing else) from now on, in this language, at
   * this address from Apple (which one login has at a time).
   */
  addPushDevice(token: string, device: string, playerId: number, zone: string, kinds: AlertKind[] = ['land'], lang: Lang = 'en') {
    this.q.addDevice.run(hashToken(token), device, playerId, zone, Date.now(), kinds.join(' '), lang);
  }

  /** A player's phones that want alerts of a kind, the newest first. */
  pushDevices(playerId: number, kind: AlertKind = 'land') {
    return this.q.devices.all(playerId, `% ${kind} %`) as { device: string; zone: string; lang: Lang }[];
  }

  hasPushDevice(playerId: number, kind: AlertKind = 'land'): boolean {
    return !!this.q.hasDevice.get(playerId, `% ${kind} %`);
  }

  /** The address of the phone with this login, if it gets alerts. */
  pushDeviceOf(token: string): string | undefined {
    return (this.q.sessionDevice.get(hashToken(token)) as { device: string } | undefined)?.device;
  }

  dropPushDevice(device: string) {
    this.q.dropDevice.run(device);
  }

  /** This login's phone gets no more alerts. */
  dropPushDeviceOf(token: string) {
    this.q.dropSessionDevice.run(hashToken(token));
  }

  /**
   * Counts pixels `team` took from a player, `at` being a cell among them. After a break longer than
   * `breakMs`, it counts as beginning again. (`old`: putting back what was counted before.)
   */
  addLoss(playerId: number, team: Team, n: number, at: Cell, now: number, breakMs: number, old?: Loss) {
    this.q.addLoss.run(playerId, team, n, old?.since ?? now, now, at.x, at.y, old?.piece ?? n, breakMs);
  }

  playersWithLosses(): number[] {
    return (this.q.losers.all() as { player_id: number }[]).map((r) => r.player_id);
  }

  losses(playerId: number): Loss[] {
    return this.q.losses.all(playerId) as unknown as Loss[];
  }

  /** Counts the pixels that a friend took among a player's losses, to name them. */
  addFriendLoss(playerId: number, by: FriendLoss) {
    this.q.addFriendLoss.run(playerId, by.id, by.team, by.n, by.last_at);
  }

  /** What friends took from a player and wasn't told yet (only who still is one). */
  friendLosses(playerId: number): FriendLoss[] {
    const all = this.q.friendLosses.all(playerId) as unknown as FriendLoss[];
    return all.filter((f) => this.areFriends(playerId, f.id));
  }

  /**
   * Keeps which pixels someone took from a player, in the order given, for the app to play it: on their way
   * (`loop` 0), or by closing a loop round them (its id). A player's are kept up to LOST_BYTES.
   */
  keepLost(playerId: number, takerId: number, team: Team, loop: number, cells: Cell[]) {
    // (What a loop fills in comes block by block of the map.)
    const list = loop ? [...cells].sort((a, b) => a.y - b.y || a.x - b.x) : cells;
    const w = new Writer();
    let x = 0, y = 0;
    for (let i = 0; i < list.length; ) {
      let end = i + 1;
      while (end < list.length && list[end].y === list[i].y && list[end].x === list[end - 1].x + 1) end++;
      w.svarint(list[i].y - y);
      w.svarint(list[i].x - x);
      w.varint(end - i);
      ({ x, y } = list[i]);
      i = end;
    }
    this.q.keepLost.run(playerId, takerId, team, loop, w.bytes(), LOST_BYTES);
  }

  /** The pixels an alert was about (`at`: when it was sent), in the order they were taken: a big loop, filled in bit by bit, is one piece. */
  lostPieces(playerId: number, at: number): LostPiece[] {
    const pieces: LostPiece[] = [];
    const loops = new Map<number, LostPiece>();
    for (const r of this.q.lostPixels.all(playerId, at) as { team: Team; loop: number; data: Uint8Array }[]) {
      let piece = loops.get(r.loop);
      if (!piece) pieces.push((piece = { team: r.team, loop: r.loop > 0, runs: [] }));
      if (r.loop) loops.set(r.loop, piece);
      const rd = new Reader(r.data);
      for (let x = 0, y = 0; !rd.done; ) {
        y += rd.svarint();
        x += rd.svarint();
        piece.runs.push(y, x, x + rd.varint() - 1);
      }
    }
    return pieces;
  }

  /** The alert about the pixels `team` took so far is on its way (or, `sent` false, wasn't sent after all). */
  lostTold(playerId: number, team: Team, at: number, sent = true) {
    this.q.lostTold.run(sent ? at : null, playerId, team, sent ? null : at);
  }

  /** Forgets the pixels of a player's alerts before this one. */
  dropLost(playerId: number, before: number) {
    this.q.dropLost.run(playerId, before);
  }

  /** Forgets what wasn't told yet of a player's losses: those to `team`, or all. */
  clearLosses(playerId: number, team: Team | null = null) {
    this.q.clearLosses.run(playerId, team);
    this.q.clearLost.run(playerId, team);
    this.q.clearFriendLosses.run(playerId, team);
  }

  saveAlert(playerId: number, alert: SavedAlert | null) {
    if (alert) this.q.saveAlert.run(playerId, alert.at, JSON.stringify(alert.taken), alert.x, alert.y, JSON.stringify(alert.friends));
    else this.q.dropAlert.run(playerId);
  }

  lastAlert(playerId: number): SavedAlert | null {
    const r = this.q.lastAlert.get(playerId) as (Omit<SavedAlert, 'taken' | 'friends'> & { taken: string; friends: string }) | undefined;
    return r ? { at: r.at, taken: JSON.parse(r.taken), friends: JSON.parse(r.friends), x: r.x, y: r.y } : null;
  }

  /** The friends in an alert by the username they have now. Who isn't one any more only counts for their team. */
  friendsNamed(playerId: number, friends: SavedAlert['friends']): LandAlert['friends'] {
    return friends.flatMap(({ id, team, n }) => (this.areFriends(playerId, id) ? [{ username: this.playerById(id)!.username, team, n }] : []));
  }

  // ---------- stats & leaderboards ----------
  statsById(id: number): PlayerStats {
    const p = this.q.playerById.get(id) as unknown as Player;
    const owned = (this.q.owned.get(id) as { owned: number } | undefined)?.owned ?? 0;
    return {
      username: p.username,
      team: p.team,
      owned,
      rank: (this.q.rank.get(owned) as { r: number }).r,
      level: levelOf(xpOf(this.progress(id))),
      key: this.playerKey(id),
    };
  }

  /**
   * What tells a player apart from others whatever their username (see PlayerStats.key): made from
   * their account's number and when it was made, without giving either away. (The game's name in it
   * keeps its small p: any change gives everyone a new key, and people's blocks go by it.)
   */
  playerKey(id: number): string {
    return createHash('sha256').update(`paper.irl player ${id} ${this.createdAt(id)}`).digest('base64url').slice(0, 10);
  }

  stats(username: string): PlayerStats | undefined {
    const p = this.playerByName(username);
    return p ? this.statsById(p.id) : undefined;
  }

  worldLeaderboard(limit = 50) {
    const teams = noTeams();
    for (const row of this.q.teamTotals.all() as { team: Team; n: number }[]) teams[row.team] = row.n ?? 0;
    return {
      entries: this.listed(this.withIdle(this.q.top.all(limit) as unknown as BoardRow[], limit)),
      teams,
      players: this.playerCount(),
    };
  }

  /** The top of a world board (`rows`), with room left filled by players who have nothing on it, at 0. */
  withIdle(rows: BoardRow[], limit: number): BoardRow[] {
    if (rows.length >= limit) return rows;
    const there = new Set(rows.map((r) => r.id));
    // (At most rows.length of these are there already, so the first `limit` accounts are enough.)
    const others = (this.q.firstPlayers.all(limit) as unknown as BoardRow[]).filter((r) => !there.has(r.id));
    return [...rows, ...others].slice(0, limit);
  }

  /** Leaderboard rows as players see them: with everyone's level. (For the rows shown, not a whole board.) */
  listed(rows: BoardRow[]): LeaderboardEntry[] {
    const counts = new Map<number, Partial<Counts>>();
    const all = this.q.progressOf.all(JSON.stringify(rows.map((r) => r.id))) as { id: number; stat: StatKey; value: number }[];
    for (const { id, stat, value } of all) counts.set(id, { ...counts.get(id), [stat]: value });
    return rows.map(({ id, username, team, value }) => ({
      username, team, value, level: levelOf(xpOf(counts.get(id) ?? {})), key: this.playerKey(id),
    }));
  }

  /** Every account, with or without pixels: the newest first. */
  newestPlayers(limit: number) {
    return this.q.newestPlayers.all(limit) as { username: string; team: Team; owned: number; joined: number }[];
  }

  // ---------- pixels ----------
  /**
   * Turns these cells `team`'s color, drawn by `playerId`, in one transaction. Cells that are
   * already that team's (drawn by you or a teammate) stay as they are. Returns the cells that
   * changed, with who held them before; everyone's counters stay consistent. The changes go into
   * the history too, unless `history` is false (a filled-in loop is recorded whole: recordFill).
   */
  paintCells(cells: Cell[], team: Team, playerId: number, opts: { history?: boolean } = {}): Painted[] {
    const now = Date.now();
    const minute = Math.floor(now / MINUTE);
    const hour = Math.floor(now / HOUR);
    const code = TEAM_CODE[team];
    const byBlock = new Map<number, Cell[]>();
    for (const c of cells) {
      const id = blockId(c.x >> BLOCK_SHIFT, c.y >> BLOCK_SHIFT);
      const list = byBlock.get(id);
      if (list) list.push(c);
      else byBlock.set(id, [c]);
    }
    const out: Painted[] = [];
    // How many pixels each player gains or loses, written once at the end.
    const owned = new Map<number, number>();
    const own = (id: number, n: number) => owned.set(id, (owned.get(id) ?? 0) + n);
    const held = new HeldChanges();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [id, list] of byBlock) {
        const row = this.q.block.get(id) as { data: Uint8Array } | undefined;
        const b = row ? decodeBlock(row.data) : emptyBlock();
        let changed = false;
        for (const { x, y } of list) {
          const i = pixelIndex(x, y);
          const prev = b.team[i];
          if (prev === code) continue;
          const tile = this.tileOf(x, y);
          const prevOwner = b.owner[i];
          if (prev) {
            own(prevOwner, -1);
            held.add(tile, prevOwner, Math.floor(b.minute[i] / 60), -1);
          }
          b.team[i] = code;
          b.owner[i] = playerId;
          b.minute[i] = minute;
          own(playerId, 1);
          held.add(tile, playerId, hour, 1);
          changed = true;
          out.push({ pixel: { x, y, team, t: now }, prevOwnerId: prev ? prevOwner : null, prevTeam: prev ? teamOfCode(prev)! : null });
        }
        if (changed) this.putBlock(id, b);
      }
      for (const [id, n] of owned) {
        if (n > 0) this.q.addOwned.run(id, n);
        else if (n < 0) this.q.takeOwned.run(-n, id);
      }
      this.applyHeld(held);
      if (opts.history !== false && out.length) {
        this.recordCells(playerId, code, out.map(({ pixel: { x, y } }) => ({ x, y, t: now })));
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return out;
  }

  /** Saves how far a player's trip has got: the one they are drawing, or (`over`) their last one. */
  saveTrip(playerId: number, over: boolean, t: SavedTrip) {
    this.q.saveTrip.run(playerId, over ? 1 : 0, t.trip, Math.round(t.at), t.meters, t.shape);
  }
  /** The trip a player was drawing is over, as it was last saved: it is their last one now. */
  endTrip(playerId: number, at: number) {
    this.q.endTrip.run(Math.round(at), playerId);
  }
  /** What is saved of a player's trips. */
  savedTrips(playerId: number): (SavedTrip & { over: boolean })[] {
    const rows = this.q.trips.all(playerId) as unknown as (SavedTrip & { over: number })[];
    return rows.map((r) => ({ ...r, over: r.over === 1 }));
  }
  /** Forgets the trips that last drew before `drew`, and the ones that were over before `ended`, with their loops. */
  dropOldTrips(drew: number, ended: number) {
    this.q.dropOldTrips.run(Math.round(drew), Math.round(ended));
    this.q.dropOldLoops.run();
  }
  /** Saves loops closed on a trip (saved before: see saveTrip), and forgets those before the one with id `from`. */
  saveLoops(playerId: number, trip: number, loops: FillEvent[], from: number) {
    for (const l of loops) this.q.saveLoop.run(l.id, playerId, trip, JSON.stringify(l));
    this.q.dropLoops.run(playerId, trip, from);
  }
  /** The loops saved of a trip, in the order they were closed. */
  savedLoops(playerId: number, trip: number): FillEvent[] {
    return (this.q.tripLoops.all(playerId, trip) as { data: string }[]).map((r) => JSON.parse(r.data) as FillEvent);
  }

  /**
   * Deletes an account and everything it made: its pixels come off the map (pixels others have
   * drawn over since are theirs, and stay), its strokes leave the time-lapse, and its sessions,
   * sign-ins, email, counts and achievements go. Returns the pixels that came off the map.
   */
  deletePlayer(playerId: number): Cell[] {
    let erased: Cell[] = [];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      erased = this.eachHeld(playerId, (b, i) => {
        b.team[i] = 0;
        b.owner[i] = 0;
        b.minute[i] = 0;
        return true;
      });
      this.dropPlayer(playerId);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    this.closeStrokes(playerId);
    return erased;
  }

  /**
   * Changes the pixels a player holds, block by block (in a transaction): `change` is given each one's
   * place in its block, and says whether to list it. Returns the listed ones.
   */
  private eachHeld(playerId: number, change: (b: BlockPixels, i: number) => boolean): Cell[] {
    const listed: Cell[] = [];
    const side = 2 ** this.placeShift;
    // Where they hold pixels: the tiles of their held counts.
    for (const { tile } of this.q.heldTilesOf.all(playerId) as { tile: string }[]) {
      const [, tx, ty] = tile.split(':').map(Number);
      for (const r of this.blocks(tx * side, ty * side, tx * side + side - 1, ty * side + side - 1, true)) {
        const b = decodeBlock(r.data!);
        const { bx, by } = blockXY(r.id);
        let left = 0, changed = false;
        for (let i = 0; i < BLOCK_PIXELS; i++) {
          if (b.team[i] && b.owner[i] === playerId) {
            if (change(b, i)) listed.push({ x: bx * BLOCK + (i & (BLOCK - 1)), y: by * BLOCK + (i >> BLOCK_SHIFT) });
            changed = true;
          }
          if (b.team[i]) left++;
        }
        if (!changed) continue;
        if (left) this.putBlock(r.id, b);
        else this.q.dropBlock.run(r.id);
      }
    }
    return listed;
  }

  /** What a player draws from now on goes into new strokes. */
  private closeStrokes(playerId: number) {
    for (const key of this.openStrokes.keys()) if (key.startsWith(`${playerId}:`)) this.openStrokes.delete(key);
  }

  /**
   * Two accounts turn out to be one player's: everything `from` drew and did becomes `into`'s, its
   * pixels and their history in that one's team's color, and `from` is deleted. Returns the pixels
   * whose color that changed.
   */
  mergePlayer(from: number, into: Player): Cell[] {
    const code = TEAM_CODE[into.team];
    let recolored: Cell[] = [];
    const run = (sql: string, ...values: (string | number)[]) => this.db.prepare(sql).run(...values);
    const streaks = [from, into.id].map((id) => this.q.streak.get(id) as { first: number; last: number } | undefined);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      recolored = this.eachHeld(from, (b, i) => {
        const other = b.team[i] !== code;
        b.team[i] = code;
        b.owner[i] = into.id;
        return other;
      });
      run(`INSERT INTO held (tile, player_id, hour, n) SELECT tile, ?, hour, n FROM held WHERE player_id = ?
           ON CONFLICT (tile, player_id, hour) DO UPDATE SET n = n + excluded.n`, into.id, from);
      run(`INSERT INTO ownership (player_id, owned) SELECT ?, owned FROM ownership WHERE player_id = ?
           ON CONFLICT (player_id) DO UPDATE SET owned = owned + excluded.owned`, into.id, from);
      run('UPDATE strokes SET player_id = ?, team = ? WHERE player_id = ?', into.id, code, from);
      // What they have done adds up; the days and streaks are put together.
      run(`INSERT INTO progress (player_id, stat, value)
             SELECT ?, stat, value FROM progress WHERE player_id = ? AND stat IN ('painted', 'distance', 'captured', 'loops')
           ON CONFLICT (player_id, stat) DO UPDATE SET value = value + excluded.value`, into.id, from);
      run(`INSERT INTO progress (player_id, stat, value)
             SELECT ?, stat, value FROM progress WHERE player_id = ? AND stat IN ('owned', 'streak')
           ON CONFLICT (player_id, stat) DO UPDATE SET value = MAX(value, excluded.value)`, into.id, from);
      const days = run(`INSERT OR IGNORE INTO progress_marks (player_id, kind, mark)
                          SELECT ?, kind, mark FROM progress_marks WHERE player_id = ? AND kind = 'days'`, into.id, from).changes;
      if (days) this.q.addStat.run(into.id, 'days', days);
      const [a, b] = streaks;
      if (a) {
        const together = b && a.first <= b.last + 1 && b.first <= a.last + 1;
        const s = together ? { first: Math.min(a.first, b.first), last: Math.max(a.last, b.last) } : b && b.last > a.last ? b : a;
        this.q.setStreak.run(into.id, s.first, s.last);
        this.q.bestStreak.run(into.id, s.last - s.first + 1);
      }
      this.q.bestOwned.run(into.id, into.id);
      // (What they drew before this week doesn't count for it.)
      run(`INSERT INTO week_start (player_id, painted) SELECT ?, painted FROM week_start WHERE player_id = ?
           ON CONFLICT (player_id) DO UPDATE SET painted = painted + excluded.painted`, into.id, from);
      // The friends they invited, and reports.
      const friends = (this.db.prepare('SELECT COUNT(*) AS n FROM invites WHERE inviter_id = ? AND player_id <> ? AND counted = 1')
        .get(from, into.id) as { n: number }).n;
      if (friends) this.q.addStat.run(into.id, 'friends', friends);
      run('UPDATE invites SET inviter_id = ? WHERE inviter_id = ? AND player_id <> ?', into.id, from, into.id);
      this.mergeFriends(from, into.id);
      run('UPDATE OR IGNORE reports SET player_id = ? WHERE player_id = ? AND reporter_id <> ?', into.id, from, into.id);
      run('UPDATE OR IGNORE reports SET reporter_id = ? WHERE reporter_id = ? AND player_id <> ?', into.id, from, into.id);
      this.dropPlayer(from);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    this.closeStrokes(from);
    return recolored;
  }

  /** What there is between `from` and others is `into`'s now: where there is something already, being friends goes before. */
  private mergeFriends(from: number, into: number) {
    for (const f of this.q.friendships.all(from) as unknown as Friendship[]) {
      const other = f.by === from ? f.to : f.by;
      if (other === into) continue;
      const there = [this.friendship(into, other), this.friendship(other, into)].filter((r) => !!r);
      if (there.length && !(f.state === 'friends' && there.every((r) => r.state === 'asked' || r.state === 'refused'))) continue;
      this.q.dropFriendship.run(into, other);
      this.q.dropFriendship.run(other, into);
      // (Nobody hears of it again: who they are friends with by now, they know.)
      this.q.setFriendship.run(f.by === from ? into : f.by, f.to === from ? into : f.to, f.state, f.at, 1);
    }
  }

  /** Deletes the rows an account has left (in a transaction). */
  private dropPlayer(playerId: number) {
    for (const table of PLAYER_TABLES) this.db.prepare(`DELETE FROM ${table} WHERE player_id = ?`).run(playerId);
    this.db.prepare('DELETE FROM reports WHERE reporter_id = ?').run(playerId);
    this.db.prepare('DELETE FROM friends WHERE friend_id = ?').run(playerId);
    this.db.prepare('UPDATE invites SET inviter_id = NULL WHERE inviter_id = ?').run(playerId);
    this.db.prepare('DELETE FROM players WHERE id = ?').run(playerId);
  }

  /**
   * A quick reader of cells' team codes (0: undrawn) for following the edges of loops: each block
   * is read once. It shows the map as it is now: make a new one after changes.
   */
  teamReader(): (x: number, y: number) => number {
    const cache = new Map<number, Uint8Array | null>();
    return (x, y) => {
      const id = blockId(x >> BLOCK_SHIFT, y >> BLOCK_SHIFT);
      let teams = cache.get(id);
      if (teams === undefined) {
        if (cache.size >= 4096) cache.clear(); // at most 16 MB
        const row = this.q.block.get(id) as { data: Uint8Array } | undefined;
        if (row) {
          const t = (teams = new Uint8Array(BLOCK_PIXELS));
          eachRun(row.data, (start, length, team) => t.fill(team, start, start + length));
        } else teams = null;
        cache.set(id, teams);
      }
      return teams ? teams[pixelIndex(x, y)] : 0;
    };
  }

  /** One cell (see paintCells): what changed, or null if it was already that team's. */
  paint(x: number, y: number, team: Team, playerId: number): Painted | null {
    return this.paintCells([{ x, y }], team, playerId)[0] ?? null;
  }

  private putBlock(id: number, b: BlockPixels) {
    const e = encodeBlock(b);
    this.q.putBlock.run(id, e.n, e.sx, e.sy, e.lastTeam, e.lastAt, e.data);
  }

  /** The ~1 km map tile of a pixel, keyed as in place_tiles (the last one is remembered: runs of pixels share one). */
  private lastTile = { tx: -1, ty: -1, key: '' };
  private tileOf(x: number, y: number) {
    const tx = x >> this.placeShift;
    const ty = y >> this.placeShift;
    const t = this.lastTile;
    if (t.tx !== tx || t.ty !== ty) this.lastTile = { tx, ty, key: `${PLACE_TILE_LEVEL}:${tx}:${ty}` };
    return this.lastTile.key;
  }

  private applyHeld(changes: HeldChanges) {
    for (const e of changes.entries) {
      if (e.n > 0) this.q.heldAdd.run(e.tile, e.player, e.hour, e.n);
      else if (e.n < 0) {
        // Pixels drawn over 400 days ago are counted in hour 0 (see compactCounts).
        if (!this.q.heldTake.run(-e.n, e.tile, e.player, e.hour).changes) this.q.heldTake.run(-e.n, e.tile, e.player, 0);
        this.q.heldDropEmpty.run(e.tile, e.player);
      }
    }
  }

  /**
   * Merges the counts of pixels drawn over 400 days ago (no time frame reaches back that far), so
   * the counts stay small however long the game runs. Returns how many counts were merged.
   */
  compactCounts(now = Date.now()): number {
    const before = Math.floor(now / HOUR) - HELD_KEEP_HOURS;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.q.heldCompact.run(before);
      const merged = Number(this.q.heldCompacted.run(before).changes);
      this.db.exec('COMMIT');
      return merged;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Sets when a pixel was drawn (tests and maintenance), keeping the counts consistent. */
  backdate(x: number, y: number, at: number): boolean {
    const id = blockId(x >> BLOCK_SHIFT, y >> BLOCK_SHIFT);
    const row = this.q.block.get(id) as { data: Uint8Array } | undefined;
    if (!row) return false;
    const b = decodeBlock(row.data);
    const i = pixelIndex(x, y);
    if (!b.team[i]) return false;
    const tile = this.tileOf(x, y);
    const held = new HeldChanges();
    held.add(tile, b.owner[i], Math.floor(b.minute[i] / 60), -1);
    b.minute[i] = Math.floor(at / MINUTE);
    held.add(tile, b.owner[i], Math.floor(b.minute[i] / 60), 1);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.applyHeld(held);
      this.putBlock(id, b);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return true;
  }

  /** Stored blocks overlapping an inclusive cell rectangle: with their pixels, or only their summaries. */
  blocks(x0: number, y0: number, x1: number, y1: number, withData: boolean): BlockRow[] {
    const max = 2 ** this.gridLevel - 1;
    [x0, y0, x1, y1] = [Math.max(0, x0), Math.max(0, y0), Math.min(max, x1), Math.min(max, y1)];
    if (x1 < x0 || y1 < y0) return [];
    const [bx0, by0, bx1, by1] = [x0 >> BLOCK_SHIFT, y0 >> BLOCK_SHIFT, x1 >> BLOCK_SHIFT, y1 >> BLOCK_SHIFT];
    const q = withData ? this.q.blocks : this.q.blockSummaries;
    const rows: BlockRow[] = [];
    if (by1 - by0 < 256) {
      // Row by row: only the blocks inside are read.
      for (let by = by0; by <= by1; by++) for (const r of q.all(blockId(bx0, by), blockId(bx1, by))) rows.push(r as unknown as BlockRow);
    } else {
      for (const r of q.all(blockId(bx0, by0), blockId(bx1, by1)) as unknown as BlockRow[]) {
        const bx = r.id % BLOCK_ROW;
        if (bx >= bx0 && bx <= bx1) rows.push(r);
      }
    }
    return rows;
  }

  /** Calls `each` for every drawn pixel in an inclusive cell rectangle: its team code, holder and minute. */
  private eachPixel(
    x0: number, y0: number, x1: number, y1: number,
    each: (x: number, y: number, team: number, owner: number, minute: number) => void,
  ) {
    for (const r of this.blocks(x0, y0, x1, y1, true)) {
      const { bx, by } = blockXY(r.id);
      const ox = bx * BLOCK;
      const oy = by * BLOCK;
      const whole = ox >= x0 && oy >= y0 && ox + BLOCK - 1 <= x1 && oy + BLOCK - 1 <= y1;
      eachRun(r.data!, (start, length, team, owner, minute) => {
        if (!team) return;
        for (let k = start; k < start + length; k++) {
          const x = ox + (k & (BLOCK - 1));
          const y = oy + (k >> BLOCK_SHIFT);
          if (whole || (x >= x0 && x <= x1 && y >= y0 && y <= y1)) each(x, y, team, owner, minute);
        }
      });
    }
  }

  /** Drawn pixels inside an inclusive cell rectangle, as players see them: team only. */
  chunk(x0: number, y0: number, x1: number, y1: number): PixelDTO[] {
    const out: PixelDTO[] = [];
    this.eachPixel(x0, y0, x1, y1, (x, y, team, _owner, minute) => out.push({ x, y, team: teamOfCode(team)!, t: minute * MINUTE }));
    return out;
  }

  /** Drawn pixels inside an inclusive cell rectangle, with who drew each (tests and maintenance). */
  region(x0: number, y0: number, x1: number, y1: number): (PixelDTO & { owner: string })[] {
    const names = new Map<number, string>();
    const out: (PixelDTO & { owner: string })[] = [];
    this.eachPixel(x0, y0, x1, y1, (x, y, team, owner, minute) => {
      let name = names.get(owner);
      if (name === undefined) names.set(owner, (name = (this.q.playerById.get(owner) as Player | undefined)?.username ?? '?'));
      out.push({ x, y, team: teamOfCode(team)!, t: minute * MINUTE, owner: name });
    });
    return out;
  }

  pixel(x: number, y: number): PixelDTO | undefined {
    const row = this.q.block.get(blockId(x >> BLOCK_SHIFT, y >> BLOCK_SHIFT)) as { data: Uint8Array } | undefined;
    if (!row) return undefined;
    const b = decodeBlock(row.data);
    const i = pixelIndex(x, y);
    return b.team[i] ? { x, y, team: teamOfCode(b.team[i])!, t: b.minute[i] * MINUTE } : undefined;
  }

  /** A chunk's drawn pixels for the map, as runs (see ChunkRuns). */
  chunkRuns(cx: number, cy: number): number[] {
    const teams = new Uint8Array(CHUNK_PIXELS);
    const x0 = cx * CHUNK_SIZE;
    const y0 = cy * CHUNK_SIZE;
    for (const r of this.blocks(x0, y0, x0 + CHUNK_SIZE - 1, y0 + CHUNK_SIZE - 1, true)) {
      const { bx, by } = blockXY(r.id);
      const lx = bx * BLOCK - x0;
      const ly = by * BLOCK - y0;
      eachRun(r.data!, (start, length, team) => {
        if (!team) return;
        // A run can go on over several of the block's rows: copied a row at a time.
        for (let k = start; k < start + length; ) {
          const row = k >> BLOCK_SHIFT;
          const col = k & (BLOCK - 1);
          const n = Math.min(start + length - k, BLOCK - col);
          const at = (ly + row) * CHUNK_SIZE + lx + col;
          teams.fill(team, at, at + n);
          k += n;
        }
      });
    }
    return teamRuns(teams);
  }

  /**
   * Pixels per player in an inclusive cell rectangle, held now and drawn at or after `since` (0:
   * any time), counting only those `keep` accepts; most first.
   */
  tally(x0: number, y0: number, x1: number, y1: number, since: number, keep?: (x: number, y: number) => boolean): BoardRow[] {
    const from = Math.floor(since / MINUTE);
    const counts = new Map<number, number>();
    this.eachPixel(x0, y0, x1, y1, (x, y, _team, owner, minute) => {
      if (minute < from || (keep && !keep(x, y))) return;
      counts.set(owner, (counts.get(owner) ?? 0) + 1);
    });
    const rows: BoardRow[] = [];
    for (const [id, value] of counts) {
      const p = this.q.playerById.get(id) as Player | undefined;
      if (p) rows.push({ id, username: p.username, team: p.team, value });
    }
    return rows.sort((a, b) => b.value - a.value || a.username.localeCompare(b.username));
  }

  /**
   * Map tiles at `level` (0–grid level) where something has happened, busiest first: pixels drawn
   * there, and ~1 km place tiles looked up there (where players have been located).
   */
  activeTiles(level: number, gridLevel: number, placeTileLevel: number): { x: number; y: number; n: number }[] {
    const tally = new Map<string, { x: number; y: number; n: number }>();
    const add = (x: number, y: number, n: number) => {
      const k = `${x}:${y}`;
      const t = tally.get(k) ?? { x, y, n: 0 };
      t.n += n;
      tally.set(k, t);
    };
    const shift = gridLevel - BLOCK_SHIFT - level;
    if (shift >= 0) for (const r of this.q.blockTiles.all(shift, shift) as { tx: number; ty: number; n: number }[]) add(r.tx, r.ty, r.n);
    const placeShift = placeTileLevel - level;
    for (const { tile } of this.q.placeTileKeys.all() as { tile: string }[]) {
      const [lv, tx, ty] = tile.split(':').map(Number);
      if (lv === placeTileLevel && placeShift >= 0) add(tx >> placeShift, ty >> placeShift, 1);
    }
    return [...tally.values()].sort((a, b) => b.n - a.n);
  }

  /**
   * Drawn pixels per block of 2^shift × 2^shift cells, busiest first, as flat [x, y, n, …] where
   * (x, y) is the cell at the average position of the block's pixels: a heat spot drawn there stays
   * on top of the actual pixels at any zoom. Blocks of 64 cells or more are counted from the
   * stored blocks' totals (whole blocks); smaller ones pixel by pixel.
   */
  density(shift: number, x0: number, y0: number, x1: number, y1: number, limit: number): number[] {
    const spots = new Map<number, { n: number; sx: number; sy: number }>();
    const add = (hx: number, hy: number, n: number, sx: number, sy: number) => {
      const key = hy * 2 ** 31 + hx;
      const s = spots.get(key);
      if (s) {
        s.n += n;
        s.sx += sx;
        s.sy += sy;
      } else spots.set(key, { n, sx, sy });
    };
    if (shift >= BLOCK_SHIFT) {
      const s = shift - BLOCK_SHIFT;
      for (const r of this.blocks(x0, y0, x1, y1, false)) {
        const { bx, by } = blockXY(r.id);
        add(bx >> s, by >> s, r.n, bx * BLOCK * r.n + r.sx, by * BLOCK * r.n + r.sy);
      }
    } else {
      this.eachPixel(x0, y0, x1, y1, (x, y) => add(x >> shift, y >> shift, 1, x, y));
    }
    const out: number[] = [];
    for (const s of [...spots.values()].sort((a, b) => b.n - a.n).slice(0, limit)) {
      out.push(Math.round(s.sx / s.n), Math.round(s.sy / s.n), s.n);
    }
    return out;
  }

  // ---------- history (time-lapse) ----------
  /**
   * Adds pixels a player turned their team's color to the history. A player's changes in a chunk
   * over a few minutes make one stroke: per pixel, its step from the one before (zigzag varints x,
   * y, from the chunk's corner for the first) and the time since (varint, tenths of a second).
   */
  private recordCells(playerId: number, team: number, cells: { x: number; y: number; t: number }[]) {
    const byChunk = new Map<number, typeof cells>();
    let latest = 0;
    for (const c of cells) {
      const chunk = (c.y >> CHUNK_SHIFT) * BLOCK_ROW + (c.x >> CHUNK_SHIFT);
      const list = byChunk.get(chunk);
      if (list) list.push(c);
      else byChunk.set(chunk, [c]);
      latest = Math.max(latest, c.t);
    }
    for (const [chunk, list] of byChunk) {
      const key = `${playerId}:${chunk}`;
      let s = this.openStrokes.get(key);
      let dirty = false;
      for (const c of list) {
        if (!s || s.team !== team || c.t - s.t0 > STROKE_MS || s.count >= STROKE_MAX) {
          if (s && dirty) this.saveStroke(s, chunk, playerId);
          s = { id: 0, team, t0: c.t, lastT: c.t, x: 0, y: 0, count: 0, w: new Writer() };
        }
        const x = c.x & (CHUNK_SIZE - 1);
        const y = c.y & (CHUNK_SIZE - 1);
        const dt = Math.max(0, Math.round((c.t - s.lastT) / 100));
        s.w.svarint(x - s.x);
        s.w.svarint(y - s.y);
        s.w.varint(dt);
        [s.x, s.y, s.lastT] = [x, y, s.lastT + dt * 100];
        s.count++;
        dirty = true;
      }
      if (s && dirty) this.saveStroke(s, chunk, playerId);
      if (s) this.openStrokes.set(key, s);
    }
    if (this.openStrokes.size > 10_000) {
      for (const [k, s] of this.openStrokes) if (latest - s.t0 > STROKE_MS) this.openStrokes.delete(k);
    }
  }

  private saveStroke(s: OpenStroke, chunk: number, playerId: number) {
    const data = s.w.bytes();
    if (s.id) this.q.updateStroke.run(data, s.id);
    else s.id = Number(this.q.insertStroke.run(chunk, playerId, s.team, 0, s.t0, data).lastInsertRowid);
  }

  /**
   * Adds a filled-in loop to the history, at time `t`: per chunk, its rows (varints: the step down
   * from the row before, the first x, then how many more), so even a huge loop takes little room.
   */
  recordFill(playerId: number, team: Team, spans: Span[], t: number) {
    // Trail times are kept to the nearest 0.1 s, so up to 50 ms late: 50 ms on, the fill comes
    // after the trail that closed it.
    t += 50;
    const byChunk = new Map<number, number[]>();
    for (const [y, x0, x1] of spans) {
      const cy = y >> CHUNK_SHIFT;
      for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx++) {
        const left = cx * CHUNK_SIZE;
        const chunk = cy * BLOCK_ROW + cx;
        let list = byChunk.get(chunk);
        if (!list) byChunk.set(chunk, (list = []));
        list.push(y & (CHUNK_SIZE - 1), Math.max(x0, left) - left, Math.min(x1, left + CHUNK_SIZE - 1) - left);
      }
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [chunk, flat] of byChunk) {
        const rows: [number, number, number][] = [];
        for (let k = 0; k < flat.length; k += 3) rows.push([flat[k], flat[k + 1], flat[k + 2]]);
        rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const w = new Writer();
        let y = 0;
        for (const [ry, a, b] of rows) {
          w.varint(ry - y);
          w.varint(a);
          w.varint(b - a);
          y = ry;
        }
        this.q.insertStroke.run(chunk, playerId, TEAM_CODE[team], 1, t, w.bytes());
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** The first `n` strokes after the one with this id. */
  strokesAfter(id: number, n: number): StrokeRow[] {
    return this.q.strokesAfter.all(id, n) as unknown as StrokeRow[];
  }

  /** The first `n` strokes after (chunk, id), by chunk and then by id, up to chunk `last`. */
  strokesInChunks(chunk: number, id: number, last: number, n: number): StrokeRow[] {
    return this.q.strokesInChunks.all(chunk, id, last, n) as unknown as StrokeRow[];
  }

  /**
   * The most recent `limit` changes in a rectangle, oldest first, each as its team's color. (With the time
   * of each, so nothing to send as it is: see toHours in lapse.ts.)
   */
  edits(x0: number, y0: number, x1: number, y1: number, limit: number): EditTuple[] {
    const chunks: number[] = [];
    for (let cy = y0 >> CHUNK_SHIFT; cy <= y1 >> CHUNK_SHIFT; cy++) {
      for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx++) chunks.push(cy * BLOCK_ROW + cx);
    }
    const strokes: EditTuple[][] = [];
    let count = 0;
    for (const r of this.q.strokesIn.iterate(JSON.stringify(chunks)) as Iterable<Omit<StrokeRow, 'id'>>) {
      const team = teamOfCode(r.team);
      if (!team) continue;
      const color = TEAM_COLORS[team];
      const ox = (r.chunk % BLOCK_ROW) * CHUNK_SIZE;
      const oy = Math.floor(r.chunk / BLOCK_ROW) * CHUNK_SIZE;
      const list: EditTuple[] = [];
      const rd = new Reader(r.data);
      if (r.kind === 0) {
        let x = 0, y = 0, t = r.t;
        while (!rd.done) {
          x += rd.svarint();
          y += rd.svarint();
          t += rd.varint() * 100;
          const ax = ox + x, ay = oy + y;
          if (ax >= x0 && ax <= x1 && ay >= y0 && ay <= y1) list.push([ax, ay, color, t]);
        }
      } else {
        let y = 0;
        while (!rd.done) {
          y += rd.varint();
          const a = rd.varint();
          const b = a + rd.varint();
          const ay = oy + y;
          if (ay < y0 || ay > y1) continue;
          for (let x = Math.max(ox + a, x0); x <= Math.min(ox + b, x1); x++) list.push([x, ay, color, r.t, 1]);
        }
      }
      if (list.length) {
        strokes.push(list);
        count += list.length;
        if (count >= limit) break;
      }
    }
    // Newest strokes were read first; in the order drawn (a stroke spans a few minutes, so by time).
    const all = strokes.reverse().flat();
    all.sort((a, b) => a[3] - b[3]);
    return all.slice(-limit);
  }

  // ---------- achievements and levels ----------
  /** A player's counts (see shared/levels.ts); 0 for anything they have not done yet. */
  progress(playerId: number): Counts {
    const counts = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Counts;
    for (const r of this.q.progress.all(playerId) as { stat: string; value: number }[]) {
      if (r.stat in counts) counts[r.stat as StatKey] = r.value;
    }
    return counts;
  }

  /**
   * Adds what a player just did to their counts: `add` to the plain counts, and `day` (a day number:
   * see shared/streak.ts) to the days they have drawn on, once each, and to their streak. Their best
   * "held at once" is updated from their ownership counter. If that makes a friend's invitation
   * count (see countInvite), says whose it was.
   */
  recordProgress(
    playerId: number,
    add: Partial<Record<'painted' | 'distance' | 'captured' | 'loops', number>>,
    day?: number,
  ): { inviter: number | null } | undefined {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [stat, n] of Object.entries(add)) if (n) this.q.addStat.run(playerId, stat, n);
      if (day !== undefined && this.q.addDay.run(playerId, day).changes) {
        this.q.addStat.run(playerId, 'days', 1);
        this.extendStreak(playerId, day);
      }
      this.q.bestOwned.run(playerId, playerId);
      const invite = add.painted ? this.countInvite(playerId) : undefined;
      this.db.exec('COMMIT');
      return invite;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /**
   * Once a player who was invited has drawn enough (INVITE_PIXELS), it counts for them and for the
   * friend who invited them (null: whose account is gone), a single time.
   */
  private countInvite(playerId: number): { inviter: number | null } | undefined {
    const invite = this.q.countInvite.get(playerId, INVITE_PIXELS) as { inviter: number | null } | undefined;
    if (!invite) return undefined;
    this.q.addStat.run(playerId, 'friends', 1);
    if (invite.inviter !== null) this.q.addStat.run(invite.inviter, 'friends', 1);
    return invite;
  }

  /** They drew on a day they hadn't yet: their streak goes on with it, or starts again. */
  private extendStreak(playerId: number, day: number) {
    const s = this.q.streak.get(playerId) as { first: number; last: number } | undefined;
    let [first, last] = [day, day];
    if (s && day === s.last + 1) first = s.first;
    // (Drawn the day before it began, or long ago, but only sent now: the phone was offline.)
    else if (s && day === s.first - 1) last = s.last;
    else if (s && day <= s.last) return;
    this.q.setStreak.run(playerId, first, last);
    this.q.bestStreak.run(playerId, last - first + 1);
  }

  /** The days in a row a player last drew on, whether or not that's over by now (null: never drew). */
  streak(playerId: number): Streak | null {
    const s = this.q.streak.get(playerId) as { first: number; last: number } | undefined;
    return s ? { days: s.last - s.first + 1, last: s.last } : null;
  }

  /** Streaks that may be about to end, of players who want to be reminded: with the last day on or after `since`. */
  streaksToRemind(since: number) {
    return this.q.streaksToRemind.all(since) as { id: number; days: number; last: number; reminded: number }[];
  }

  /** They have been told on `day` that their streak is about to end. */
  streakReminded(playerId: number, day: number) {
    this.q.setReminded.run(day, playerId);
  }

  // ---------- neighbourhood cache ----------
  hoodsAt(lng: number, lat: number): StoredHood[] {
    return this.q.hoodsAt.all(lng, lng, lat, lat) as unknown as StoredHood[];
  }

  hoodsIn(west: number, south: number, east: number, north: number): StoredHood[] {
    return this.q.hoodsIn.all(west, east, south, north) as unknown as StoredHood[];
  }

  saveHoods(tile: string, hoods: (Omit<StoredHood, 'rings'> & { rings: [number, number][][] })[]) {
    const now = Date.now();
    this.db.exec('BEGIN');
    try {
      for (const h of hoods) {
        this.q.upsertHood.run(h.id, h.name, h.kind, h.area, h.west, h.south, h.east, h.north, JSON.stringify(h.rings), now);
      }
      this.q.setCoverage.run(tile, now);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  coverage(tile: string): number | undefined {
    return (this.q.coverage.get(tile) as { fetched_at: number } | undefined)?.fetched_at;
  }

  // ---------- city / country ----------
  /**
   * Leaderboard rows (pixels held right now that were drawn at or after `since`; 0 = all time),
   * worldwide or in one city or country, most first.
   */
  boardRows(since: number, area?: { kind: 'city' | 'country'; id: number }): BoardRow[] {
    const hour = Math.floor(since / HOUR);
    const rows = !area
      ? this.q.boardWorld.all(hour)
      : area.kind === 'city'
        ? this.q.boardCity.all(area.id, hour)
        : this.q.boardCountry.all(area.id, hour);
    return rows as unknown as BoardRow[];
  }

  areaById(id: number): AreaRow | undefined {
    return this.q.areaById.get(id) as AreaRow | undefined;
  }

  areaByKey(key: string): AreaRow | undefined {
    return this.q.areaByKey.get(key) as AreaRow | undefined;
  }

  hoodById(id: string): StoredHood | undefined {
    return this.q.hoodById.get(id) as StoredHood | undefined;
  }

  /** Records a city's outline (null: OpenStreetMap has none), with its bounding box. */
  saveShape(id: number, osm: string | null, shape: { geometry: string; bbox: [number, number, number, number] } | null) {
    const [w, s, e, n] = shape?.bbox ?? [null, null, null, null];
    this.q.saveShape.run(id, osm, w, s, e, n, shape?.geometry ?? null, Date.now());
  }

  shape(id: number): ShapeRow | undefined {
    return this.q.shape.get(id) as ShapeRow | undefined;
  }

  /** City outlines overlapping a box. */
  shapesIn(west: number, south: number, east: number, north: number, limit = 200): (ShapeRow & { name: string })[] {
    return this.q.shapesIn.all(west, east, south, north, limit) as unknown as (ShapeRow & { name: string })[];
  }

  /** Cities whose outline has not been looked up yet, each with one of its lookup tiles. */
  citiesWithoutShape(limit: number): { id: number; tile: string }[] {
    return this.q.citiesWithoutShape.all(limit) as { id: number; tile: string }[];
  }

  /**
   * Pixels per team in each city (keyed by area id) or country (keyed by its "country:xx" key),
   * drawn at or after `since`.
   */
  teamsByArea(kind: 'city' | 'country', since: number): Map<string, Record<Team, number>> {
    const rows = (kind === 'city' ? this.q.cityTeams : this.q.countryTeams).all(Math.floor(since / HOUR)) as {
      id: number | string;
      team: Team;
      n: number;
    }[];
    const out = new Map<string, Record<Team, number>>();
    for (const r of rows) {
      const key = String(r.id);
      const t = out.get(key) ?? noTeams();
      t[r.team] += r.n;
      out.set(key, t);
    }
    return out;
  }

  /** The id of a city or country, added the first time it is seen. */
  areaId(kind: 'city' | 'country', key: string, name: string): number {
    return (this.q.areaId.get(kind, key, name) as { id: number }).id;
  }

  areaName(id: number): string | undefined {
    return (this.q.areaName.get(id) as { name: string } | undefined)?.name;
  }

  placeTile(tile: string): (PlaceIds & { fetched_at: number }) | undefined {
    return this.q.placeTile.get(tile) as (PlaceIds & { fetched_at: number }) | undefined;
  }

  /**
   * Records which city and country a ~1 km map tile is in. The leaderboards count a tile's pixels
   * for them from then on, including pixels drawn there before.
   */
  savePlaceTile(tile: string, place: PlaceIds) {
    this.q.setPlaceTile.run(tile, place.city, place.country, Date.now());
  }

  /** ~1 km map tiles (at PLACE_TILE_LEVEL) holding pixels whose city and country are not known yet. */
  unplacedTiles(limit: number): { tx: number; ty: number }[] {
    return (this.q.unplacedTiles.all(limit) as { tile: string }[]).map(({ tile }) => {
      const [, tx, ty] = tile.split(':').map(Number);
      return { tx, ty };
    });
  }

  close() {
    this.db.close();
  }
}

/** Ids in the areas table; 0 = none (e.g. at sea). */
export interface AreaRow {
  id: number;
  kind: 'city' | 'country';
  key: string;
  name: string;
}
export interface ShapeRow {
  id: number;
  osm: string | null;
  west: number | null;
  south: number | null;
  east: number | null;
  north: number | null;
  geometry: string | null;
  fetched_at: number;
}

export interface PlaceIds {
  city: number;
  country: number;
}
