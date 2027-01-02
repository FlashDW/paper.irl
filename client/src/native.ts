import { Capacitor, registerPlugin } from '@capacitor/core';
import { startupMark } from './startupLog';

/**
 * The game as an iPhone app (Capacitor: these same pages, in an app). The app uses the phone's own
 * location, buzz and keep-awake, and talks to the live server (SERVER). Otherwise it runs in a web
 * browser: as the website (viewOnly), or to try changes out (see `website` in server/config.ts). A
 * build for the app (vite --mode app) knows it is one, so what only a browser needs is left out of it.
 */
export const isApp = import.meta.env.MODE === 'app' || Capacitor.isNativePlatform();

/**
 * The game's website: the live map for anyone to look at. Playing takes the app, so there's no signing
 * up or logging in here, your location isn't asked for, and nothing is saved in the browser. (The
 * server says so in the page: see viewPage in server/site.ts.)
 */
export const viewOnly = !isApp && document.querySelector('meta[name="paperirl-view-only"]') !== null;

/**
 * The game server's address: empty in a browser (the server that served the page), and the
 * live server for the app, set when it is built (VITE_SERVER_URL in client/.env.app).
 */
export const SERVER = ((import.meta.env.VITE_SERVER_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

/**
 * The app's version as on the App Store (1.0, 1.0.1…), built in when GitHub builds it for upload
 * (VITE_APP_VERSION). Empty in a browser and in other builds, which are never asked to update.
 */
export const APP_VERSION = isApp ? ((import.meta.env.VITE_APP_VERSION as string | undefined) ?? '').trim() : '';

/** A short buzz on the phone: in the app, and in browsers that can (not Safari). */
export function buzz(pattern: number[]) {
  if (!isApp) {
    navigator.vibrate?.(pattern);
    return;
  }
  import('@capacitor/haptics')
    .then(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success }))
    .catch(() => {});
}

/** The small knock a button that matters gives: starting to draw, and stopping. (In the app only.) */
export function tap() {
  if (!isApp) return;
  import('@capacitor/haptics')
    .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Medium }))
    .catch(() => {});
}

/**
 * Keeps the screen on (phones stop sending your location once it goes dark) until the returned
 * function is called.
 */
export function keepScreenOn(): () => void {
  if (isApp) {
    // (The module, not the plugin: a promise that resolves to a Capacitor plugin never settles, as
    // the plugin answers to `then` too.)
    const plugin = import('@capacitor-community/keep-awake');
    let stopped = false;
    plugin
      .then(({ KeepAwake }) => {
        if (!stopped) return KeepAwake.keepAwake();
      })
      .catch(() => {});
    return () => {
      stopped = true;
      plugin.then(({ KeepAwake }) => KeepAwake.allowSleep()).catch(() => {});
    };
  }
  if (!('wakeLock' in navigator)) return () => {};
  let lock: WakeLockSentinel | null = null;
  let stopped = false;
  const acquire = () => {
    if (document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(
      (l) => {
        if (stopped) void l.release();
        else lock = l;
      },
      () => {},
    );
  };
  acquire();
  // The browser lets the lock go whenever the page is hidden: take it again on coming back.
  document.addEventListener('visibilitychange', acquire);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', acquire);
    void lock?.release();
  };
}

/** Once the game is on screen, the app's launch screen gives way to it. */
export function appReady() {
  startupMark('game on screen');
  if (isApp) import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide()).catch(() => {});
}

/** What to share: a text, or a picture (a PNG, in base64). `title`: what Apple's sheet calls it. */
export type Share = { title: string } & ({ text: string } | { image: string });
/** Apple's share sheet (ios/App/App/ShareSheetPlugin.swift). */
const shareSheet = isApp && Capacitor.isPluginAvailable('ShareSheet') ? registerPlugin<{ share(what: Share): Promise<{ shared: boolean }> }>('ShareSheet') : null;
export const canShare = shareSheet !== null;
/** Opens the share sheet. True once it was shared (or saved, or copied), false if they closed it without. */
export async function share(what: Share): Promise<boolean> {
  if (!shareSheet) return false;
  return (await shareSheet.share(what)).shared === true;
}

/** The iPhone's own settings the game goes by (ios/App/App/PhoneSettingsPlugin.swift). */
export interface PhoneSettings {
  /** Differentiate Without Color is on, in its accessibility settings. */
  withoutColor: boolean;
  /** The language iOS shows the app in ("en", "es"…). */
  language: string;
}
const phoneSettings = isApp && Capacitor.isPluginAvailable('PhoneSettings') ? registerPlugin<{ read(): Promise<PhoneSettings> }>('PhoneSettings') : null;
export const canReadSettings = phoneSettings !== null;
/** Tells `then` what they are: now, and each time the app comes back (they can only change outside it). */
export function watchPhoneSettings(then: (settings: PhoneSettings) => void) {
  if (!phoneSettings) return;
  const read = () => void phoneSettings.read().then(then, () => {});
  read();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && read());
}

/** Apple's rating pop-up (ios/App/App/RatingPlugin.swift); see rating.ts for when. */
const rating = isApp && Capacitor.isPluginAvailable('Rating') ? registerPlugin<{ ask(): Promise<void> }>('Rating') : null;
export const canAskForRating = rating !== null;
/** Asks for a rating. False if it couldn't (iOS doesn't say whether the pop-up really came up). */
export async function askForRating(): Promise<boolean> {
  if (!rating) return false;
  try {
    await rating.ask();
    return true;
  } catch {
    return false;
  }
}
