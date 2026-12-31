import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, type PermissionState } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { ALERT_KINDS, OWNER_ALERTS, type AlertKind } from '../../shared/alerts';
import { localZone } from '../../shared/streak';
import { api } from './api';
import { noticeWhenStopped } from './backgroundTrip';
import { t, useLang } from './lang';
import { isApp } from './native';

/**
 * Notifications in the iPhone app, each kind with a switch in your settings. Alerts come from the
 * server (server/alerts.ts): when another team takes your land, when your streak is about to end, for
 * friend requests, and for whoever looks after the game, when someone makes an account. Each is off until
 * you turn it on, there or on the card after drawing; the first time, the iPhone then asks too. Two come
 * once the iPhone lets the app send notifications, unless you turn them off: the ones for friend requests,
 * and the one for drawing that stopped by itself, which is the phone's own (backgroundTrip.ts).
 *
 * What you chose is kept on this phone; the iPhone's own permission can change any time in its
 * Settings. So the two are put together whenever the app opens, and the phone's address for alerts
 * (which Apple may change) is sent to the server again.
 */
export type NoticeKind = AlertKind | 'stopped';
const CHOICE_KEY: Record<NoticeKind, string> = {
  land: 'paperirl.alerts',
  streak: 'paperirl.alerts.streak',
  stopped: 'paperirl.alerts.stopped',
  friend: 'paperirl.alerts.friend',
  joined: 'paperirl.alerts.joined',
};
/** In the order of their switches. */
const NOTICE_KINDS: NoticeKind[] = ['land', 'streak', 'friend', 'stopped', 'joined'];
/** On without a word from you, once the iPhone lets the app send notifications. */
const ON_BY_ITSELF: NoticeKind[] = ['friend', 'stopped'];
type Choice = 'on' | 'no' | null;
const canAlert = isApp && Capacitor.isPluginAvailable('PushNotifications');
const choice = (kind: NoticeKind) => (canAlert ? localStorage.getItem(CHOICE_KEY[kind]) : null) as Choice;
const choices = () => Object.fromEntries(NOTICE_KINDS.map((k) => [k, choice(k)])) as Record<NoticeKind, Choice>;
const wants = (kind: NoticeKind) => choice(kind) === 'on' || (choice(kind) === null && ON_BY_ITSELF.includes(kind));
/** The server's kinds that are turned on. */
const wanted = () => ALERT_KINDS.filter(wants);

/** blocked: you want them, but notifications are off for the app in the iPhone's Settings. */
export type AlertState = 'off' | 'on' | 'blocked';
export interface Alerts {
  /** The kinds this phone and server have for you, if any. */
  kinds: NoticeKind[];
  state: (kind: NoticeKind) => AlertState;
  /** Whether to offer a kind on a card: it's off, you haven't said no, and neither has the iPhone. */
  canOffer: (kind: NoticeKind) => boolean;
  /** Asks the iPhone (the first time) whether the game may send notifications at all. */
  allow: () => Promise<boolean>;
  /** Asks the iPhone (the first time) and turns a kind on. An error says what went wrong. */
  turnOn: (kind: NoticeKind) => Promise<AlertState>;
  turnOff: (kind: NoticeKind) => Promise<void>;
  /** "Not now": don't offer this kind again. */
  decline: (kind: NoticeKind) => void;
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
    const failed = () => done(() => reject(new Error(t('Couldn’t change your notifications. Check your connection and try again.'))));
    const timer = setTimeout(failed, 20_000);
    const hooks = [
      PushNotifications.addListener('registration', (r) => done(() => resolve(r.value))),
      PushNotifications.addListener('registrationError', failed),
    ];
    Promise.all(hooks).then(() => PushNotifications.register()).catch(failed);
  });
}

/** `offered`: whether the server can send alerts. `owner`: you look after the game. */
export function useAlerts(token: string | null, offered: boolean, owner: boolean): Alerts {
  const [chosen, setChosen] = useState(choices);
  /** Whether the iPhone lets the app send notifications, as last looked up (null: not yet). */
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const kinds = useMemo(() => {
    const has = (k: NoticeKind) => k === 'stopped' || (offered && (owner || !OWNER_ALERTS.includes(k)));
    return canAlert && token ? NOTICE_KINDS.filter(has) : [];
  }, [token, offered, owner]);
  const who = useRef(token);
  who.current = token;

  const choose = useCallback((kind: NoticeKind, c: Choice) => {
    if (c) localStorage.setItem(CHOICE_KEY[kind], c);
    else localStorage.removeItem(CHOICE_KEY[kind]);
    setChosen(choices());
  }, []);

  /** Tells the server which alerts this phone gets from now on (not given: the ones turned on by then). */
  const register = useCallback(
    async (about?: AlertKind[]) => {
      const device = await phoneAddress();
      if (!token || who.current !== token) throw new Error(t('You’re logged out.'));
      const now = about ?? wanted();
      if (now.length) await api.alerts.on(token, device, localZone(), now);
    },
    [token],
  );

  // As the app opens (and comes back from the iPhone's Settings): what you chose, if the iPhone lets it.
  useEffect(() => {
    if (!canAlert || !token) return;
    let gone = false;
    const look = async () => {
      const { receive } = await PushNotifications.checkPermissions(); // (asks the player nothing)
      if (gone) return;
      setPermission(receive);
      if (offered && receive === 'granted' && wanted().length) await register();
    };
    const back = () => document.visibilityState === 'visible' && void look().catch(() => {});
    void look().catch(() => {});
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', back);
    };
  }, [token, offered, register]);

  const allowed = permission === null || permission === 'granted';
  const state = (kind: NoticeKind): AlertState => {
    if (ON_BY_ITSELF.includes(kind) && chosen[kind] === null) return permission === 'granted' ? 'on' : 'off';
    return chosen[kind] !== 'on' ? 'off' : allowed ? 'on' : 'blocked';
  };
  const canOffer = (kind: NoticeKind) =>
    kinds.includes(kind) && chosen[kind] === null && state(kind) === 'off' && permission !== null && permission !== 'denied';

  const whenStopped = state('stopped') === 'on';
  const lang = useLang(); // (the app keeps the notice's words, for when it needs them)
  useEffect(() => noticeWhenStopped(whenStopped), [whenStopped, lang]);

  const allow = useCallback(async () => {
    const { receive } = await PushNotifications.requestPermissions();
    setPermission(receive);
    return receive === 'granted';
  }, []);
  const turnOn = useCallback(
    async (kind: NoticeKind) => {
      const ok = await allow();
      if (ok) {
        const about = ALERT_KINDS.filter((k) => k === kind || wants(k));
        // (The phone's own needs no server. Alerts that were waiting for the iPhone's yes start too, if they can.)
        if (kind !== 'stopped') await register(about);
        else if (about.length) void register(about).catch(() => {});
      }
      choose(kind, 'on');
      return ok ? 'on' : 'blocked';
    },
    [allow, register, choose],
  );

  /** None come to this phone from the server any more, even if it can't be told now. */
  const silence = () => void PushNotifications.unregister().catch(() => {});
  const turnOff = useCallback(
    async (kind: NoticeKind) => {
      if (kind === 'stopped') return choose(kind, 'no');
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
  const decline = useCallback((kind: NoticeKind) => choose(kind, 'no'), [choose]);

  return { kinds, state, canOffer, allow, turnOn, turnOff, decline, forget };
}

/** What an alert says, and what it is about (an AlertKind, or 'test'; and which player, if it's about one). */
export interface AlertNote {
  kind: string;
  player?: string;
  title: string;
  body: string;
}
/**
 * `tapped`: an alert was opened (also the one that opened the app). `received`: one came while the
 * game is on screen, where the iPhone doesn't show it. Returns a function that stops listening.
 */
export function onAlerts(on: { tapped: (a: AlertNote) => void; received: (a: AlertNote) => void }): () => void {
  if (!canAlert) return () => {};
  const note = (n: { title?: string; body?: string; data?: { kind?: unknown; player?: unknown } }): AlertNote => ({
    kind: String(n.data?.kind ?? ''),
    player: typeof n.data?.player === 'string' ? n.data.player : undefined,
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
