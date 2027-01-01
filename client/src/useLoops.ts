import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { FillEvent } from '../../shared/protocol';
import { api } from './api';
import type { CanvasMap, Pad, ShowOptions } from './canvasMap';
import { buzz } from './native';

/** Back at the game, nothing plays for this long (ms): the phone is still opening it. */
const SETTLE_MS = 700;
/** What more there may be is waited for this long at most (ms): a connection that has died takes far longer to give up. */
const GATHER_MS = 4000;
/** What can't be shown yet is tried again after this long (ms). */
const AGAIN_MS = 500;
/** With no answer, the server is asked again this long after (ms), so many times in all. */
const ASK_AGAIN_MS = 2000;
const MOST_TRIES = 4;

/**
 * The loops you close, each shown whole while it fills in (CanvasMap.showLoops): at once if you are
 * looking at the map. The ones you couldn't see (the phone was locked, another app or one of the game's
 * own screens was open) wait, and when you are back the map goes to each of them, in the order they were
 * closed, and shows it filling in. What the app itself
 * never heard of, since phones stop a page in the background, the server tells (GET /api/loops).
 */
export function useLoops(o: {
  map: RefObject<CanvasMap | null>;
  token: string | null;
  /** The trip being drawn, or the last one, by its id (0: none). */
  trip: RefObject<number>;
  /** The last loop shown, as saved with the trip (0: none). It is kept up to date here. */
  seen: RefObject<number>;
  /** The map is there to see: nothing over it, and nothing else playing on it. */
  free: boolean;
  /** The map has found you (it flies there first when the app opens). */
  arrived: () => boolean;
  /** More is on its way: what was drawn while offline, or while the phone was locked, is being sent. */
  gathering: () => boolean;
  home: ShowOptions['home'];
}) {
  const now = useRef(o);
  now.current = o;
  /** Waiting to be shown, by id. */
  const waiting = useRef(new Map<number, FillEvent>());
  /** The last one the map was given. */
  const given = useRef(o.seen.current);
  /** The server is being asked, and is to be asked once more after (`again`). */
  const asking = useRef(false);
  const again = useRef(false);
  /** On opening, the map goes to you first: whether it has, and since when that's waited for. */
  const opened = useRef({ at: Date.now(), done: false });
  /** When you came back to the game, and when the ones waiting began to. */
  const back = useRef(0);
  const since = useRef(0);
  const later = useRef(0);

  /** Gives loops to the map. */
  const give = (loops: FillEvent[], missed: boolean) => {
    const { map, seen } = now.current;
    let buzzed = false;
    const ok = map.current?.showLoops(loops, missed, {
      room: freeRoom,
      home: () => now.current.home(),
      onFill: (loop, missed) => {
        seen.current = Math.max(seen.current, loop.id);
        if (missed && !buzzed) buzz([18, 40, 28]);
        buzzed = true;
      },
    });
    if (ok) given.current = Math.max(given.current, ...loops.map((l) => l.id));
    return !!ok;
  };
  const more = () => asking.current || now.current.gathering();
  const canSee = () => now.current.free && !document.hidden;
  /**
   * Shows what is waiting, as soon as it can be seen: tried again until then (the map may still be loading,
   * or the phone opening the game).
   */
  const show = useCallback(() => {
    clearTimeout(later.current);
    if (!waiting.current.size || !canSee()) return; // (then it's called when you are back, or the map is free)
    const time = Date.now();
    let ready = opened.current.done;
    // (If you can't be found, the map isn't waited for.)
    if (!ready && (now.current.arrived() || time - opened.current.at > 8000)) opened.current.done = true;
    if (time - back.current < SETTLE_MS || (more() && time - Math.max(back.current, since.current) < GATHER_MS)) ready = false;
    const loops = [...waiting.current.values()].sort((a, b) => a.id - b.id);
    now.current.map.current?.expectLoops(loops);
    if (ready && give(loops, true)) return waiting.current.clear();
    later.current = window.setTimeout(show, AGAIN_MS);
  }, []);
  const wait = (loop: FillEvent) => {
    if (!waiting.current.size) since.current = Date.now();
    waiting.current.set(loop.id, loop);
  };

  /** You closed a loop, just now (its pixels aren't on the map yet). */
  const closed = useCallback((loop: FillEvent) => {
    if (loop.id <= given.current) return;
    if (!waiting.current.size && canSee() && !more() && Date.now() - back.current >= SETTLE_MS && give([loop], false)) return;
    wait(loop);
    show();
  }, []);

  /** Asks the server for the loops of this trip that weren't shown, and shows them. */
  const look = useCallback(async () => {
    if (asking.current) return void (again.current = true);
    asking.current = true;
    let failed = 0;
    do {
      again.current = false;
      const { token, trip } = now.current;
      if (!token || !trip.current) break;
      const asked = Date.now();
      try {
        const { loops } = await api.loops(token, trip.current, given.current);
        if (now.current.token === token) for (const l of loops) if (l.id > given.current) wait(l);
      } catch {
        // (With no connection, they are asked for again when it's back too.)
        if (++failed >= MOST_TRIES || document.hidden) break;
        await new Promise((res) => setTimeout(res, asked + ASK_AGAIN_MS - Date.now()));
        again.current = true;
      }
      show();
    } while (again.current);
    asking.current = false;
    show();
  }, []);

  useEffect(() => {
    if (o.free) show();
  }, [o.free]);
  useEffect(() => {
    const change = () => {
      if (!document.hidden) {
        opened.current.at = back.current = Date.now();
        void look();
        return show();
      }
      // What hadn't had its turn yet is shown when you're back.
      now.current.map.current?.stopShow();
      given.current = now.current.seen.current;
    };
    document.addEventListener('visibilitychange', change);
    return () => {
      document.removeEventListener('visibilitychange', change);
      clearTimeout(later.current);
    };
  }, []);
  // Another account: not its loops.
  useEffect(
    () => () => {
      if (waiting.current.size) now.current.map.current?.stopShow();
      waiting.current.clear();
    },
    [o.token],
  );

  return { closed, look };
}

/** The part of the screen between the game's bars, with room for a short message above the bottom one. */
export function freeRoom(): Pad {
  const h = window.innerHeight;
  const edge = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  // (An achievement often comes with the loop.)
  const top = Math.max(...['.topbar', '.status', '.celebrate'].map((s) => edge(s)?.bottom ?? 0)) + 14;
  const side = window.innerWidth <= 720 ? 22 : 80;
  // (On a small phone with a tall card at the bottom, the loop comes first.)
  const bottom = Math.min(h - (edge('.bottom')?.top ?? h) + 56, h - top - 150);
  return { top, bottom: Math.max(20, bottom), left: side, right: side };
}
