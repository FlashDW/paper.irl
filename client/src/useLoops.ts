import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { FillEvent } from '../../shared/protocol';
import { api } from './api';
import type { CanvasMap, Pad, ShowOptions } from './canvasMap';
import { buzz } from './native';

/**
 * The loops you close, each shown whole while it fills in (CanvasMap.showLoops): at once if you are
 * looking at the map. The ones you couldn't see (the phone was locked, another app or one of the game's
 * own screens was open) wait, and are shown filling in when you are back at the map. What the app itself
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
  const asking = useRef(false);
  const opened = useRef({ at: Date.now(), done: false });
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
  const canShow = () => now.current.free && !document.hidden && !asking.current && !now.current.gathering();
  /** Shows what is waiting, if it can be seen now. */
  const show = useCallback(() => {
    clearTimeout(later.current);
    if (!waiting.current.size || !canShow()) return;
    const { done, at } = opened.current;
    if (!done) {
      // (On opening, the map goes to you first. If you can't be found, it isn't waited for.)
      if (now.current.arrived() || Date.now() - at > 8000) opened.current.done = true;
      later.current = window.setTimeout(show, 600);
      return;
    }
    const loops = [...waiting.current.values()].sort((a, b) => a.id - b.id);
    if (give(loops, true)) waiting.current.clear();
  }, []);

  /** You closed a loop, just now (its pixels aren't on the map yet). */
  const closed = useCallback((loop: FillEvent) => {
    if (loop.id <= given.current) return;
    if (waiting.current.size || !canShow() || !give([loop], false)) waiting.current.set(loop.id, loop);
  }, []);

  /** Back at the game: asks the server for the loops of this trip that weren't shown, and shows them. */
  const look = useCallback(async () => {
    const { token, trip } = now.current;
    if (!token || !trip.current || asking.current) return show();
    asking.current = true;
    try {
      const { loops } = await api.loops(token, trip.current, given.current);
      if (now.current.token === token) for (const l of loops) if (l.id > given.current) waiting.current.set(l.id, l);
    } catch {
      // (No connection: they are asked for again when it's back.)
    } finally {
      asking.current = false;
    }
    show();
  }, []);

  useEffect(() => {
    if (o.free) show();
  }, [o.free]);
  useEffect(() => {
    const away = () => {
      if (!document.hidden) return;
      // What was being shown and hadn't had its turn is shown when you're back.
      now.current.map.current?.stopShow();
      given.current = now.current.seen.current;
    };
    document.addEventListener('visibilitychange', away);
    return () => {
      document.removeEventListener('visibilitychange', away);
      clearTimeout(later.current);
    };
  }, []);
  // Another account: not its loops.
  useEffect(() => () => waiting.current.clear(), [o.token]);

  return { closed, look };
}

/** The part of the screen between the game's bars, with room for a short message above the bottom one. */
function freeRoom(): Pad {
  const h = window.innerHeight;
  const edge = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  // (An achievement often comes with the loop.)
  const top = Math.max(...['.topbar', '.status', '.celebrate'].map((s) => edge(s)?.bottom ?? 0)) + 14;
  const side = window.innerWidth <= 720 ? 22 : 80;
  // (On a small phone with a tall card at the bottom, the loop comes first.)
  const bottom = Math.min(h - (edge('.bottom')?.top ?? h) + 56, h - top - 150);
  return { top, bottom: Math.max(20, bottom), left: side, right: side };
}
