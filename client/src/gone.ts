import { useEffect, useState } from 'react';

/**
 * How long the connection may be away, with the game on screen, before the game says so. It always is
 * for about a second after the phone was locked, as iOS cuts it off there: that's nothing to worry
 * anyone with, and what was drawn is safe either way (trip.ts).
 */
export const GONE_AFTER_MS = 4000;

/** Says whether it has been away that long, until told to stop. Time in the background doesn't count. */
export function watchGone(say: (gone: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const look = () => {
    clearTimeout(timer);
    say(false);
    if (document.visibilityState === 'visible') timer = setTimeout(() => say(true), GONE_AFTER_MS);
  };
  look();
  document.addEventListener('visibilitychange', look);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', look);
    say(false);
  };
}

/** The connection has been away long enough to say so. */
export function useGone(connected: boolean): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => (connected ? undefined : watchGone(setGone)), [connected]);
  return gone;
}
