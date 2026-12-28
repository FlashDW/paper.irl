import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { ALERT_KINDS, type AlertKind } from '../../shared/alerts';
import { localZone } from '../../shared/streak';
import { api } from './api';
import { isApp } from './native';

/**
 * Alerts in the iPhone app (server/alerts.ts sends them): when another team takes your land, and when
 * your streak is about to end. Each is off until you turn it on, in your profile or on the card after
 * drawing; the first time, the iPhone then asks too.
 *
 * What you chose is kept on this phone; the iPhone's own permission can change any time in its
 * Settings. So the two are put together whenever the app opens, and the phone's address for alerts
 * (which Apple may change) is sent to the server again.
 */
const CHOICE_KEY: Record<AlertKind, string> = { land: 'paperirl.alerts', streak: 'paperirl.alerts.streak' };
type Choice = 'on' | 'no' | null;
const canAlert = isApp && Capacitor.isPluginAvailable('PushNotifications');
const choice = (kind: AlertKind) => (canAlert ? localStorage.getItem(CHOICE_KEY[kind]) : null) as Choice;
const choices = () => Object.fromEntries(ALERT_KINDS.map((k) => [k, choice(k)])) as Record<AlertKind, Choice>;
/** The kinds that are turned on. */
const wanted = () => ALERT_KINDS.filter((k) => choice(k) === 'on');

/** blocked: you want them, but notifications are off for the app in the iPhone's Settings. */
export type AlertState = 'off' | 'on' | 'blocked';
export interface Alerts {
  /** Whether this phone and server have alerts at all. */
  available: boolean;
  state: (kind: AlertKind) => AlertState;
  /** Whether to offer a kind after drawing: it's off, and you haven't said no. */
  canOffer: (kind: AlertKind) => boolean;
  /** Asks the iPhone (the first time) and turns a kind on. An error says what went wrong. */
  turnOn: (kind: AlertKind) => Promise<AlertState>;
  turnOff: (kind: AlertKind) => Promise<void>;
  /** "Not now": don't offer this kind again. */
  decline: (kind: AlertKind) => void;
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
    const failed = () => done(() => reject(new Error("Couldn't change your alerts. Check your connection and try again.")));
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
  const available = canAlert && offered && !!token;
  const [chosen, setChosen] = useState(choices);
  /** Whether the iPhone lets the app send notifications, as last looked up. */
  const [allowed, setAllowed] = useState(true);
  const who = useRef(token);
  who.current = token;

  const choose = useCallback((kind: AlertKind, c: Choice) => {
    if (c) localStorage.setItem(CHOICE_KEY[kind], c);
    else localStorage.removeItem(CHOICE_KEY[kind]);
    setChosen(choices());
  }, []);

  /** Tells the server which alerts this phone gets from now on (not given: the ones turned on by then). */
  const register = useCallback(
    async (kinds?: AlertKind[]) => {
      const device = await phoneAddress();
      if (!token || who.current !== token) throw new Error('Logged out.');
      const about = kinds ?? wanted();
      if (about.length) await api.alerts.on(token, device, localZone(), about);
    },
    [token],
  );

  // As the app opens (and comes back from the iPhone's Settings): what you chose, if the iPhone lets it.
  useEffect(() => {
    if (!available) return;
    let gone = false;
    const look = async () => {
      if (!wanted().length) return;
      const { receive } = await PushNotifications.checkPermissions();
      if (gone || !wanted().length) return;
      setAllowed(receive === 'granted');
      if (receive === 'granted') await register();
    };
    const back = () => document.visibilityState === 'visible' && void look().catch(() => {});
    void look().catch(() => {});
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
    };
  }, [available, register]);

  const state = (kind: AlertKind): AlertState => (chosen[kind] !== 'on' ? 'off' : allowed ? 'on' : 'blocked');

  const turnOn = useCallback(
    async (kind: AlertKind) => {
      const { receive } = await PushNotifications.requestPermissions();
      const ok = receive === 'granted';
      if (ok) await register(ALERT_KINDS.filter((k) => k === kind || choice(k) === 'on'));
      choose(kind, 'on');
      setAllowed(ok);
      return ok ? 'on' : 'blocked';
    },
    [register, choose],
  );

  /** None come to this phone any more, even if the server can't be told now. */
  const silence = () => void PushNotifications.unregister().catch(() => {});
  const turnOff = useCallback(
    async (kind: AlertKind) => {
      const left = wanted().filter((k) => k !== kind);
      if (left.length && allowed) await register(left);
      choose(kind, 'no'); // (and it isn't offered again)
      if (left.length) return;
      silence();
      if (token) await api.alerts.off(token).catch(() => {});
    },
    [token, allowed, register, choose],
  );
  const forget = useCallback(() => {
    const on = wanted();
    if (!on.length) return;
    for (const k of on) choose(k, null);
    silence();
  }, [choose]);
  const decline = useCallback((kind: AlertKind) => choose(kind, 'no'), [choose]);

  return { available, state, canOffer: (kind) => available && chosen[kind] === null, turnOn, turnOff, decline, forget };
}

/** What an alert says, and what it is about (an AlertKind, or 'test'). */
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
