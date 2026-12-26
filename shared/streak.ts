/**
 * Streaks: how many days in a row a player has drawn. The days are their own, by the calendar where
 * their phone is, and are kept as numbers: days since 1970-01-01. The server counts them (see
 * Store.recordProgress); whether today is one of them, or the streak is over, the app works out
 * itself, so it stays right past midnight.
 */
export interface Streak {
  /** Days in a row, up to and including `last`. */
  days: number;
  /** The last day they drew on. */
  last: number;
}

/** The number of a date on the calendar (month: 1 to 12). */
export const dayNumber = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day) / 86_400_000;

/** Today, by this device's calendar. */
export const localDay = (now = new Date()) => dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** This device's time zone (America/New_York), for the server to go by the same calendar. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * A streak as it stands on `day`: how many days, and whether that day counts already (`done`). It is
 * over once a whole day went by without drawing.
 */
export function streakOn(s: Streak | null | undefined, day: number): { days: number; done: boolean } {
  if (!s || s.last < day - 1) return { days: 0, done: false };
  return { days: s.days, done: s.last >= day };
}
