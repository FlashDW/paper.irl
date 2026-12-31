import { registerPlugin } from '@capacitor/core';
import { TEAM_NAMES, TRIP_UPLOAD_PATH, type Team } from '../../shared/protocol';
import { locale, t } from './lang';
import { isApp, SERVER } from './native';
import { colorBlind, teamColor } from './teamColors';
import { LOCK_SCREEN, parseRecorded, STOPPED_NOTICE, type Fix, type Recorded, type Walk } from './trip';

/**
 * Drawing with the phone locked, in the iPhone app.
 *
 * A phone stops running the page while it is in the background (the screen locked, or another app
 * open), so the page can't send where you go. The app itself can: while drawing, it records the walk
 * there (ios/App/App/BackgroundTripPlugin.swift) and sends it to the server as it goes, every 10
 * seconds or so (TRIP_UPLOAD_PATH), which draws it at once, on the trip's trail: other players see
 * it as it happens. What it couldn't send (no signal) it hands over when the page is back, which
 * sends it like fixes held back while offline (trip.ts), and with it what the uploads drew, for the
 * page to count. So the whole route is drawn, loops included. A browser can't do this: there,
 * drawing pauses in the background.
 */
export const canDrawInBackground = isApp;

/** A fix as the app takes it: where, how precise (metres) and when (ms since 1970). */
type AppFix = { lat: number; lng: number; accuracy: number; t: number };

interface BackgroundTripPlugin {
  start(o: { trip: number; url: string; token: string }): Promise<{ background?: boolean }>;
  stop(): Promise<void>;
  take(): Promise<unknown>;
  handOver(o: { trip: number; fixes: AppFix[]; last: AppFix | null }): Promise<void>;
  setNotices(o: { title: string; texts: Record<string, string> }): Promise<void>;
  showProgress(o: Progress): Promise<void>;
}
/** What the lock screen shows (LockScreen/DrawingNow.swift). */
type Progress = Walk & {
  trip: number;
  color: number;
  /** In color-blind mode: the team whose shape to show. */
  shape?: Team;
  locale: string;
  words: Record<keyof typeof LOCK_SCREEN, string>;
  /** What it says when drawing stops by itself, by the reason. */
  reasons: Record<string, string>;
}
const plugin = canDrawInBackground ? registerPlugin<BackgroundTripPlugin>('BackgroundTrip') : null;

/** Where the app sends the walk (the game's server). */
const uploadUrl = () => new URL(TRIP_UPLOAD_PATH, SERVER || location.origin).href;

/**
 * Starts recording trip `trip` while the app is in the background (going on with it if that's the
 * one it is recording), sending it to the server as the player whose login is `token`. Whether it
 * can (false in a browser).
 */
export async function startRecording(trip: number, token: string): Promise<boolean> {
  if (!plugin) return false;
  try {
    return (await plugin.start({ trip, url: uploadUrl(), token })).background === true;
  } catch {
    return false;
  }
}

const appFix = ({ lat, lng, accuracy, t }: Fix): AppFix => ({ lat, lng, accuracy, t });

/**
 * Going into the background: the fixes of trip `trip` the server hasn't had yet (no signal) go to the
 * app, which sends them first, from `last`, the last one the server had. (The page keeps them too,
 * till it knows they were sent: see takeRecorded.)
 */
export function handOver(trip: number, held: Fix[], last: Fix | null) {
  if (!plugin || !trip) return;
  const fixes = held.filter((f) => f.trip === trip && !f.simulated).map(appFix);
  try {
    plugin.handOver({ trip, fixes, last: last && !last.simulated ? appFix(last) : null }).catch(() => {});
  } catch {
    // (Nothing to hand over to: the app sends only what it records.)
  }
}

/**
 * Whether the phone tells the player with a notification when drawing stops by itself in the
 * background, or the app is closed while drawing. (The app makes it: it comes without a signal too.)
 */
export function noticeWhenStopped(on: boolean) {
  plugin?.setNotices(on ? { title: t(STOPPED_NOTICE.title), texts: stoppedTexts() } : { title: '', texts: {} }).catch(() => {});
}
const stoppedTexts = () => Object.fromEntries(Object.entries(STOPPED_NOTICE.texts).map(([reason, text]) => [reason, t(text)]));

/**
 * The lock screen shows trip `trip` while it is being recorded, with what the player has drawn so far
 * (ios/App/App/DrawingOnLockScreen.swift). In the background, where the page stops, the app counts on
 * from here with what its uploads draw.
 */
export function showOnLockScreen(trip: number, { painted, meters, loops }: Walk, team: Team) {
  const { title, stopped, pixels, distance, loops: loopsWord } = LOCK_SCREEN;
  plugin
    ?.showProgress({
      trip,
      painted,
      meters,
      loops,
      color: teamColor(team),
      ...(colorBlind() && { shape: team }),
      locale: locale(),
      words: { title: t(title, { team: t(TEAM_NAMES[team]) }), stopped: t(stopped), pixels: t(pixels), distance: t(distance), loops: t(loopsWord) },
      reasons: stoppedTexts(),
    })
    .catch(() => {});
}

/** Stops recording, and forgets what wasn't taken. */
export function stopRecording() {
  plugin?.stop().catch(() => {});
}

/**
 * What was recorded and not sent since the last time (then no longer kept by the app), with what the
 * uploads drew and the last fix the server has; null if there's no app to ask.
 */
export async function takeRecorded(): Promise<Recorded | null> {
  if (!plugin) return null;
  try {
    // (Not waiting long: the page holds its own fixes back until this answers. The app answers once
    // an upload under way is done, which gives up after 15 seconds.)
    const taken = await Promise.race([plugin.take(), new Promise<null>((res) => setTimeout(() => res(null), 20_000))]);
    return taken === null ? null : parseRecorded(taken);
  } catch {
    return null;
  }
}
