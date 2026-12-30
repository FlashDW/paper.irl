import type { PlainKey } from './lang';
import type { Walk } from './trip';

/**
 * Helping someone new along, as the tour no longer comes first: what to tell them while they draw, until
 * they have closed a loop, and what to offer someone who is at home and isn't going anywhere right now.
 */

/** What a player has drawn since they started playing (their counts; not known right away). */
type Ever = { painted: number; loops: number } | undefined;

/** By then there is a line to see (about 150 m), and it's time to turn it into a loop. */
export const LINE_PIXELS = 10;

/** While drawing: get going, or go back to where the line began. Nothing more once they know loops. */
export type Hint = 'go' | 'back';
export function hintFor(ever: Ever, walk: Walk): Hint | null {
  if (!ever || ever.loops || walk.loops) return null;
  return walk.painted < LINE_PIXELS ? 'go' : 'back';
}

/** Someone who has hardly drawn anything yet. */
export const isNew = (ever: Ever) => !!ever && !ever.loops && ever.painted < LINE_PIXELS;

/** Someone new who isn't getting anywhere after drawing for this long is probably at home... */
export const STILL_AFTER_MS = 40_000;
/** ...where location wanders over a pixel or two by itself. */
export const isStill = (walk: Walk) => walk.painted <= 3;

/** A time to come back at, to pick for a reminder. */
export interface Later {
  label: PlainKey;
  at: Date;
}
/** Three of them, as the clock stands: when people may be out and about. */
export function laterTimes(now = new Date()): Later[] {
  const at = (day: number, hour: number, minute = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
  const h = now.getHours();
  const soon: Later = { label: 'In an hour', at: new Date(now.getTime() + 3600_000) };
  if (h >= 5 && h < 17) {
    // (Around the same time tomorrow: they have time for it now.)
    return [soon, { label: 'This evening', at: at(0, 18) }, { label: 'Tomorrow', at: h < 9 ? at(1, 9) : at(1, h, now.getMinutes()) }];
  }
  // (After midnight, tomorrow is once they have slept.)
  const day = h < 5 ? 0 : 1;
  const morning: Later = { label: 'Tomorrow morning', at: at(day, 9) };
  const evening: Later = { label: 'Tomorrow evening', at: at(day, 18) };
  return h >= 17 && h < 21 ? [soon, morning, evening] : [morning, { label: 'Tomorrow at noon', at: at(day, 12) }, evening];
}
