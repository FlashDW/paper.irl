import type { Walk } from './trip';

/**
 * When to ask players what they think of the game, with Apple's own rating pop-up (askForRating in
 * native.ts). Only in the iPhone app, and only right after a good moment: a walk that took land with
 * a loop, from the second one on, so nobody is asked before they know the game. Then not again for
 * months. (iOS has the last word on whether it comes up, and never shows it more than 3 times a year.)
 */
const KEY = 'paperirl.rating';
/** A good walk closed a loop and took at least this many pixels (a block or two)... */
export const GOOD_WALK_PIXELS = 100;
/** ...and it takes this many of them on this phone before asking. */
export const GOOD_WALKS = 2;
/** Asked again after this long at the earliest. */
export const ASK_AGAIN_MS = 120 * 24 * 60 * 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** Good walks so far (counted up to GOOD_WALKS), and when they were last asked (0: never). */
type Saved = { walks: number; asked: number };

function load(store: Store): Saved {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  try {
    const s = JSON.parse(store.getItem(KEY) ?? '') as Partial<Saved> | null;
    return { walks: n(s?.walks), asked: n(s?.asked) };
  } catch {
    return { walks: 0, asked: 0 };
  }
}

/** A walk just ended: counts it if it was a good one, and says whether now is the time to ask. */
export function ratingDue(walk: Walk, store: Store = localStorage, now = Date.now()): boolean {
  if (!walk.loops || walk.painted < GOOD_WALK_PIXELS) return false;
  const { walks, asked } = load(store);
  const good = Math.min(GOOD_WALKS, walks + 1);
  if (good !== walks) store.setItem(KEY, JSON.stringify({ walks: good, asked }));
  // (A clock set back since doesn't put it off for longer than that.)
  return good >= GOOD_WALKS && (asked === 0 || Math.abs(now - asked) >= ASK_AGAIN_MS);
}

/** They have just been asked. */
export function ratingAsked(store: Store = localStorage, now = Date.now()) {
  store.setItem(KEY, JSON.stringify({ ...load(store), asked: now }));
}
