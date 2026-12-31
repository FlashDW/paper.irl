import type {
  Account,
  AreaMap,
  AreaScope,
  AuthResult,
  BoardScope,
  ChunkRuns,
  Drawing,
  Friend,
  History,
  FriendAsked,
  Friends,
  FromContacts,
  Invites,
  Leaderboard,
  LoginProvider,
  OtherAccount,
  Period,
  PlayerStats,
  ReportedPlayer,
  ReportReason,
  ServerConfig,
  SignInReply,
  TripLoops,
} from '../../shared/protocol';

import type { AlertKind, LandAlert } from '../../shared/alerts';
import { localZone } from '../../shared/streak';
import { forgetLogin, keepLogin, TOKEN_KEY } from './keptLogin';
import { lang, t } from './lang';
import { SERVER, viewOnly } from './native';

/** This device's login (null: nobody plays on it yet). */
export const getToken = () => (viewOnly ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (token: string) => {
  localStorage.setItem(TOKEN_KEY, token);
  keepLogin(token);
};
export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  forgetLogin();
};

/** What players see when the game's server doesn't answer: no connection, or the server is down. */
const UNREACHABLE = 'Can’t reach Paper.irl. Check your internet connection and try again.';

const unreachable = (cause: unknown) => Object.assign(new Error(t(UNREACHABLE)), { cause });

/** The player a report or one of the owner's tools is about (see PlayerStats.key). */
type Meant = Pick<PlayerStats, 'username' | 'key'>;
const meant = ({ username, key }: Meant) => ({ username, key });

/** A leaderboard's time frame. Today, this week, … began at midnight here: by this device's time zone. */
const during = (period: Period) => `period=${period}${period === 'all' ? '' : `&zone=${encodeURIComponent(localZone())}`}`;

/** An address on the server, with the language to answer in. (Without one it's English, as for older apps.) */
const inLang = (path: string) => (lang() === 'en' ? path : `${path}${path.includes('?') ? '&' : '?'}lang=${lang()}`);

/**
 * A request to the game's server. With no answer at all, the error says so plainly (browsers only
 * say "Failed to fetch" or "Load failed"); a request cancelled on purpose stays an AbortError.
 * What the server says about it comes in the language shown.
 */
const request = (path: string, init?: RequestInit) =>
  fetch(SERVER + inLang(path), init).catch((e: unknown) => {
    throw init?.signal?.aborted ? e : unreachable(e);
  });

/**
 * The server said no: its message, and which `field` of what was sent it is about, if one. `expired`:
 * signing in with Google or Apple took too long, and has to start again. `opens`: the other account that
 * a Google or Apple login opens already, so it can't open this one.
 */
export type ServerError = Error & { status?: number; field?: string; expired?: boolean; opens?: OtherAccount };

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    const { error, field, expired, opens } = body as { error?: string } & Pick<ServerError, 'field' | 'expired' | 'opens'>;
    // 502 to 504 without the server's own message: the host couldn't reach the game's server.
    const gateway = r.status >= 502 && r.status <= 504;
    const err = new Error(error ?? (gateway ? t(UNREACHABLE) : t('Request failed ({status})', { status: r.status })));
    throw Object.assign(err, { status: r.status, field, expired, opens }) satisfies ServerError;
  }
  // A reply cut short (e.g. its request was cancelled) is an error, not an empty answer, and one
  // that isn't the server's (e.g. a Wi-Fi network's sign-in page) means it wasn't reached.
  try {
    return (await r.json()) as T;
  } catch (e) {
    throw (e as Error).name === 'AbortError' ? e : unreachable(e);
  }
}

const post = (path: string, body: object, token?: string | null) =>
  request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

export type Area = { x0: number; y0: number; x1: number; y1: number };
const box = (a: Area) => `x0=${a.x0}&y0=${a.y0}&x1=${a.x1}&y1=${a.y1}`;

/** What Google or Apple give when a player signs in with them. */
export interface SignInProof {
  /** The signed ID token, which the server checks. */
  token: string;
  /** Apple in the iPhone app: a one-time code for the server (see server/apple.ts). */
  code?: string;
  /** Apple, the first time only: the player's name, to suggest a username. */
  name?: string;
}

/** The username of the friend who invited someone, and whether they play on another team than that friend (`apart`). */
export type Invited = { friend: string; apart: boolean };

/**
 * `from`, when logging in: the login this phone has been playing with, to an account nobody else can log
 * in to. What was drawn with it comes along (see isUnsaved).
 */
export const api = {
  config: () => request(`/api/config`).then((r) => json<ServerConfig>(r)),
  /** To play without signing up: an account with a made-up name (and who invited them, if someone did). */
  start: (invited?: Invited) => post('/api/start', { ...invited }).then((r) => json<AuthResult>(r)),
  /** The app was opened on this phone for the first time: the server only counts it. */
  opened: () => post('/api/opened', {}).then((r) => json<{ ok: true }>(r)),
  /** A new account; with an email, a link to confirm it is sent there. */
  register: (username: string, password: string, email?: string, invited?: Invited) =>
    post('/api/register', { username, password, email, ...invited }).then((r) => json<AuthResult>(r)),
  /** Log in with a username, or with an account's confirmed email. */
  login: (username: string, password: string, from?: string) =>
    post('/api/login', { username, password, from }).then((r) => json<AuthResult>(r)),
  /** Emails a link to set a new password, if the account has a confirmed email. Always answers ok. */
  forgotPassword: (login: string) => post('/api/password/forgot', { login }).then((r) => json<{ ok: true }>(r)),
  /** Sets a new password with an emailed link: logs out everywhere else and in here. */
  resetPassword: (link: string, password: string) =>
    post('/api/password/reset', { token: link, password }).then((r) => json<AuthResult>(r)),
  confirmEmail: (link: string) => post('/api/email/confirm', { token: link }).then((r) => json<{ ok: true; email: string }>(r)),
  /** Sends a link to confirm a new email (null removes the account's email). */
  setEmail: (token: string, email: string | null) =>
    post('/api/email', { email }, token).then((r) => json<{ ok: true; account: Account }>(r)),
  cancelEmail: (token: string) => post('/api/email/cancel', {}, token).then((r) => json<{ ok: true; account: Account }>(r)),
  /** Sign in with Google or Apple. A first sign-in asks for a username (`needsName`). */
  signIn: (provider: LoginProvider, proof: SignInProof, from?: string) =>
    post(`/api/signin/${provider}`, { ...proof, from }).then((r) => json<SignInReply>(r)),
  finishSignIn: (ticket: string, username: string, invited?: Invited) =>
    post('/api/signin/finish', { ticket, username, ...invited }).then((r) => json<AuthResult>(r)),
  linkLogin: (token: string, provider: LoginProvider, proof: SignInProof) =>
    post(`/api/signin/${provider}/link`, proof, token).then((r) => json<{ ok: true; account: Account }>(r)),
  unlinkLogin: (token: string, provider: LoginProvider) =>
    post(`/api/signin/${provider}/unlink`, {}, token).then((r) => json<{ ok: true; account: Account }>(r)),
  logout: (token: string) => post('/api/logout', {}, token).catch(() => undefined),
  /** The shape of what you drew on a trip (its id), while the server has it. */
  drawing: (token: string, trip: number) =>
    request(`/api/drawing?trip=${trip}`, { headers: { authorization: `Bearer ${token}` } }).then((r) => json<Drawing>(r)),
  /**
   * The loops you closed on a trip after the one with id `after`, while the server has them. (Asked for as
   * the phone wakes up, when a connection from before may be dead: it isn't waited for long.)
   */
  loops: (token: string, trip: number, after: number) =>
    request(`/api/loops?trip=${trip}&after=${after}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) }).then((r) => json<TripLoops>(r)),
  /** Who invited you, and who you invited. */
  invites: (token: string) => request('/api/invites', { headers: { authorization: `Bearer ${token}` } }).then((r) => json<Invites>(r)),
  /** The friend with this username, who invited you. (With an account, it fails if it's too late to say so.) */
  inviter: (friend: string, token?: string) =>
    request(`/api/inviter?friend=${encodeURIComponent(friend)}`, token ? { headers: { authorization: `Bearer ${token}` } } : undefined).then((r) => json<Friend>(r)),
  /** Says who invited you after all, and takes the team you picked (only before drawing anything). */
  joinFriend: (token: string, invited: Invited) => post('/api/invites', invited, token).then((r) => json<Invites>(r)),
  /** Your friends, and requests to be one (each answers with the lists as they are then). */
  friends: {
    list: (token: string) => request('/api/friends', { headers: { authorization: `Bearer ${token}` } }).then((r) => json<Friends>(r)),
    /** Asks someone, or says yes if they had asked you. With no key, by a username typed in. */
    ask: (token: string, { username, key }: { username: string; key?: string }) =>
      post('/api/friends', { username, key }, token).then((r) => json<FriendAsked>(r)),
    /** Not friends any more, your request taken back, or theirs refused. */
    drop: (token: string, player: Meant) => post('/api/friends/drop', meant(player), token).then((r) => json<Friends>(r)),
    /** Blocked here (or not any more): they aren't friends then, and can't ask. */
    block: (token: string, player: Meant, on: boolean) =>
      post('/api/friends/block', { ...meant(player), on }, token).then((r) => json<Friends>(r)),
    /** Whether you look for friends in your contacts, and can be found in others'. */
    lookInContacts: (token: string, on: boolean) => post('/api/friends/contacts/on', { on }, token).then((r) => json<Friends>(r)),
    /** Who of them plays, by the codes of their addresses (see contacts.ts). */
    contacts: (token: string, codes: string[]) => post('/api/friends/contacts', { codes }, token).then((r) => json<FromContacts>(r)),
  },
  /** Alerts on this phone (see alerts.ts). */
  alerts: {
    /** About these, and nothing else. */
    on: (token: string, device: string, zone: string, kinds: AlertKind[]) =>
      post('/api/alerts', { device, zone, kinds }, token).then((r) => json<{ ok: true }>(r)),
    off: (token: string) => post('/api/alerts/off', {}, token).then((r) => json<{ ok: true }>(r)),
    /** The last one about land you got: who took how much, and where. */
    last: (token: string) =>
      request('/api/alerts/last', { headers: { authorization: `Bearer ${token}` } }).then((r) => json<{ alert: LandAlert | null }>(r)),
    /** For whoever looks after the game: one to this phone, a few seconds from now. */
    test: (token: string) => post('/api/alerts/test', {}, token).then((r) => json<{ ok: true }>(r)),
  },
  /** Reports a player to whoever looks after the game. */
  report: (token: string, player: Meant, reason: ReportReason, note: string) =>
    post('/api/report', { ...meant(player), reason, note }, token).then((r) => json<{ ok: true }>(r)),
  /** For whoever looks after the game: reported players, and what can be done about them. */
  admin: {
    reports: (token: string) =>
      request(`/api/admin/reports`, { headers: { authorization: `Bearer ${token}` } }).then((r) => json<{ players: ReportedPlayer[] }>(r)),
    /** One player: with no key, by a username typed in (theirs, or one they had if nobody else has it). */
    player: (token: string, { username, key }: { username: string; key?: string }) =>
      request(`/api/admin/players/${encodeURIComponent(username)}${key ? `?key=${encodeURIComponent(key)}` : ''}`, {
        headers: { authorization: `Bearer ${token}` },
      }).then((r) => json<{ player: ReportedPlayer }>(r)),
    /** Gives them a plain name, which they can't change until unlockName. */
    rename: (token: string, player: Meant) =>
      post('/api/admin/rename', meant(player), token).then((r) => json<{ ok: true; username: string }>(r)),
    unlockName: (token: string, player: Meant) =>
      post('/api/admin/unlock-name', meant(player), token).then((r) => json<{ ok: true }>(r)),
    remove: (token: string, player: Meant) => post('/api/admin/remove', meant(player), token).then((r) => json<{ ok: true }>(r)),
    dismiss: (token: string, player: Meant) => post('/api/admin/dismiss', meant(player), token).then((r) => json<{ ok: true }>(r)),
    /** A link that lets the player set a new password (once, for a day), to send them. */
    resetLink: (token: string, player: Meant) =>
      post('/api/admin/reset-link', meant(player), token).then((r) => json<{ ok: true; url: string }>(r)),
  },
  /** Gives you another username, if nobody has it (twice a day; and not with Account.nameLocked). */
  changeUsername: (token: string, username: string) =>
    post('/api/account/username', { username }, token).then((r) => json<{ username: string; account: Account }>(r)),
  /** Deletes the account and everything it made: with its password, or else its username typed out. */
  deleteAccount: (token: string, proof: { password: string } | { username: string }) =>
    post('/api/account/delete', proof, token).then((r) => json<{ ok: true }>(r)),
  setPassword: (token: string, password: string, current?: string) =>
    post('/api/password', { password, current }, token).then((r) => json<{ ok: true; signedOutOthers: boolean }>(r)),
  me: (token: string) =>
    request(`/api/me`, { headers: { authorization: `Bearer ${token}` } }).then((r) => json<PlayerStats>(r)),
  player: (username: string) =>
    request(`/api/players/${encodeURIComponent(username)}`).then((r) => json<PlayerStats>(r)),
  /**
   * A leaderboard. Every scope but the world and friends is for an area: the one around cell `where`, or one
   * picked on the map (`{ area: id }`). With a token it includes your place.
   */
  leaderboard: (
    scope: BoardScope,
    period: Period,
    where: { x: number; y: number } | { area: string } | null,
    token: string | null,
    signal?: AbortSignal,
  ) => {
    const at = !where ? '' : 'area' in where ? `&area=${encodeURIComponent(where.area)}` : `&x=${where.x}&y=${where.y}`;
    return request(`/api/leaderboard?scope=${scope}&${during(period)}${at}`, {
      signal,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }).then((r) => json<Leaderboard>(r));
  },
  /** Neighbourhoods or cities in a view (outlines except for `have`), and team totals per area. */
  areas: (scope: AreaScope, period: Period, view: number[], have: string[], signal?: AbortSignal) => {
    const [w, s, e, n] = view.map((v) => v.toFixed(5));
    const q = `scope=${scope}&${during(period)}&w=${w}&s=${s}&e=${e}&n=${n}&have=${have.map(encodeURIComponent).join(',')}`;
    return request(`/api/areas?${q}`, { signal }).then((r) => json<AreaMap>(r));
  },
  /** The drawn pixels of a chunk, as runs: each pixel's team only, never who drew it. */
  chunk: (cx: number, cy: number, signal?: AbortSignal) =>
    request(`/api/chunks/${cx}/${cy}`, { signal }).then((r) => json<ChunkRuns>(r)),
  heat: (level: number, a: Area, signal?: AbortSignal) =>
    request(`/api/heat?level=${level}&${box(a)}`, { signal }).then((r) => json<{ level: number; cells: number[] }>(r)),
  /** The history of a part of the map, in squares of about `step` pixels a side. */
  edits: (a: Area, step: number, signal?: AbortSignal) => request(`/api/edits?${box(a)}&step=${step}`, { signal }).then((r) => json<History>(r)),
};
