import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { api } from './api';
import { isApp } from './native';

/**
 * Alerts in the iPhone app when another team takes your land (server/alerts.ts sends them). They're
 * off until you turn them on, in your profile or on the card after a walk; the iPhone then asks too.
 *
 * What you chose is kept on this phone; the iPhone's own permission can change any time in its
 * Settings. So the two are put together whenever the app opens, and the phone's address for alerts
 * (which Apple may change) is sent to the server again.
 */
const CHOICE_KEY = 'paperirl.alerts';
const canAlert = isApp && Capacitor.isPluginAvailable('PushNotifications');
const choice = () => localStorage.getItem(CHOICE_KEY) as 'on' | 'no' | null;

/**
 * none: this server or device has no alerts. blocked: you want them, but notifications are off for
 * the app in the iPhone's Settings.
 */
export type AlertsState = 'none' | 'off' | 'on' | 'blocked';
export interface Alerts {
  state: AlertsState;
  /** Whether to offer them after a walk: they're off, and you haven't said no. */
  canOffer: boolean;
  /** Asks the iPhone (the first time) and turns them on. An error says what went wrong. */
  turnOn: () => Promise<AlertsState>;
  turnOff: () => Promise<void>;
  /** "Not now": don't offer them again. */
  decline: () => void;
  /** Logged out on this phone. */
  forget: () => void;
}

/** The phone's address for alerts, from Apple. */
function phoneAddress(): Promise<string> {
  return new Promise((resolve, reject) => {
    const done = (then: () => void) => {
      clearTimeout(timer);
      for (const h of hooks) void h.then((l) => l.remove());
      then();
    };
    const failed = () => done(() => reject(new Error("Couldn't turn alerts on. Check your connection and try again.")));
    const timer = setTimeout(failed, 20_000);
    const hooks = [
      PushNotifications.addListener('registration', (t) => done(() => resolve(t.value))),
      PushNotifications.addListener('registrationError', failed),
    ];
    Promise.all(hooks).then(() => PushNotifications.register()).catch(failed);
  });
}

/** `offered`: whether the server can send them. */
export function useAlerts(token: string | null, offered: boolean): Alerts {
  const there = canAlert && offered && !!token;
  const [state, setState] = useState<AlertsState>('none');
  const [declined, setDeclined] = useState(() => choice() === 'no');
  const who = useRef(token);
  who.current = token;

  const register = useCallback(async () => {
    const device = await phoneAddress();
    if (!token || who.current !== token) throw new Error('Logged out.');
    await api.alerts.on(token, device, Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [token]);

  // As the app opens (and comes back from the iPhone's Settings): what you chose, if the iPhone lets it.
  useEffect(() => {
    if (!there) return setState('none');
    let gone = false;
    const look = async () => {
      if (choice() !== 'on') return setState('off');
      const { receive } = await PushNotifications.checkPermissions();
      if (gone || choice() !== 'on') return;
      setState(receive === 'granted' ? 'on' : 'blocked');
      if (receive === 'granted') await register();
    };
    const back = () => document.visibilityState === 'visible' && void look().catch(() => {});
    void look().catch(() => {});
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
    };
  }, [there, register]);

  const turnOn = useCallback(async () => {
    const { receive } = await PushNotifications.requestPermissions();
    if (receive === 'granted') await register();
    localStorage.setItem(CHOICE_KEY, 'on');
    setDeclined(false);
    const now = receive === 'granted' ? 'on' : 'blocked';
    setState(now);
    return now;
  }, [register]);

  const forget = useCallback(() => {
    if (choice() !== 'on') return;
    localStorage.removeItem(CHOICE_KEY);
    setState((s) => (s === 'none' ? s : 'off'));
    void PushNotifications.unregister().catch(() => {}); // (so none come, even if the server can't be told now)
  }, []);
  const turnOff = useCallback(async () => {
    forget();
    if (token) await api.alerts.off(token).catch(() => {});
  }, [token, forget]);
  const decline = useCallback(() => {
    localStorage.setItem(CHOICE_KEY, 'no');
    setDeclined(true);
  }, []);

  return { state, canOffer: state === 'off' && !declined, turnOn, turnOff, decline, forget };
}

/** What an alert says, and what it is about ('land', or 'test'). */
export interface AlertNote {
  kind: string;
  title: string;
  body: string;
}
/**
 * `tapped`: an alert was opened (also the one that opened the app). `received`: one came while the
 * game is on screen, where the iPhone doesn't show it. Returns a function that stops listening.
 */
export function onAlerts(on: { tapped: (a: AlertNote) => void; received: (a: AlertNote) => void }): () => void {
  if (!canAlert) return () => {};
  const note = (n: { title?: string; body?: string; data?: { kind?: unknown } }): AlertNote => ({
    kind: String(n.data?.kind ?? ''),
    title: n.title ?? '',
    body: n.body ?? '',
  });
  const hooks = [
    PushNotifications.addListener('pushNotificationActionPerformed', (a) => a.actionId === 'tap' && on.tapped(note(a.notification))),
    PushNotifications.addListener('pushNotificationReceived', (n) => on.received(note(n))),
  ];
  return () => {
    for (const h of hooks) void h.then((l) => l.remove());
  };
}
