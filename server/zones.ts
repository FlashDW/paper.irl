import type { Period } from '../shared/protocol.js';
import { dayNumber } from '../shared/streak.js';

/** Time zones: what the clock and the calendar say where a player's phone is. */

/** What they say, by zone (making one of these takes a while, so they're kept). */
const clocks = new Map<string, Intl.DateTimeFormat>();
function clockIn(zone: string): Intl.DateTimeFormat {
  let c = clocks.get(zone);
  if (!c) {
    c = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' });
    if (clocks.size > 1000) clocks.clear(); // (there are only some 600)
    clocks.set(zone, c);
  }
  return c;
}

/** Whether this is a time zone's name as phones give it (America/New_York) that this server knows. */
export function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false;
  try {
    clockIn(zone);
    return true;
  } catch {
    return false;
  }
}

/** A time zone's name, or UTC if this server doesn't know it. */
export const knownZone = (zone: unknown): string => (isZone(zone) ? zone : 'UTC');

/** The day (a day number: see shared/streak.ts) and the hour (0 to 23) at a moment, in a time zone. */
export function timeIn(zone: string, at: number): { day: number; hour: number } {
  const p: Record<string, number> = {};
  for (const { type, value } of clockIn(knownZone(zone)).formatToParts(at)) p[type] = Number(value);
  return { day: dayNumber(p.year, p.month, p.day), hour: p.hour };
}

/** The day at a moment, going by the sun at this longitude: good enough when the time zone isn't known. */
export const dayBySun = (lng: number, at: number) => Math.floor((at + (lng / 360) * 86_400_000) / 86_400_000);

const DAY = 86_400_000;
const QUARTER = 15 * 60_000;

/**
 * The moment a day (a day number) begins in a time zone: midnight, or whenever its clocks go on to if
 * they skip that. (Found by halving: days begin on a quarter hour, 14 hours before London's to 12 after.)
 */
function dayStart(zone: string, day: number): number {
  let before = (day * DAY) / QUARTER - 15 * 4;
  let from = (day * DAY) / QUARTER + 13 * 4;
  while (from - before > 1) {
    const mid = Math.floor((before + from) / 2);
    if (timeIn(zone, mid * QUARTER).day >= day) from = mid;
    else before = mid;
  }
  return from * QUARTER;
}

/**
 * When a leaderboard's time frame began, in a time zone: today, this week (from Monday), this month or
 * this year. (All time: 0.)
 */
export function periodStart(period: Period, zone: string, at: number): number {
  if (period === 'all') return 0;
  const { day } = timeIn(zone, at);
  const date = new Date(day * DAY);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() + 1];
  const first = {
    day,
    week: day - ((date.getUTCDay() + 6) % 7),
    month: dayNumber(year, month, 1),
    year: dayNumber(year, 1, 1),
  }[period];
  return dayStart(zone, first);
}
