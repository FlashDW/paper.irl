import { formatDistance } from '../../shared/levels';
import type { Leaderboard } from '../../shared/protocol';
import { LAPSE_HOUR_MS } from '../../shared/replay';
import { locale, t } from './lang';
import type { Walk } from './trip';

/** "1,284", the way of the language shown. */
export const num = (n: number) => n.toLocaleString(locale());

/** The same in little room: "1.3K", "24K". */
export const shortNum = (n: number) =>
  n < 1000 ? num(n) : n.toLocaleString(locale(), { notation: 'compact', maximumFractionDigits: n < 100_000 ? 1 : 0 });

/** The hour a moment is in, with the day: "Dec 31, 2026, 3:00 – 3:59 PM". */
export const hourText = (t: number) => {
  const start = t - (t % LAPSE_HOUR_MS);
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).formatRange(start, start + 59 * 60_000);
};
/** "1 pixel", "1,284 pixels". */
export const pixelsText = (n: number) => t('{n} {n|pixel|pixels}', { n });
export const loopsText = (n: number) => t('{n} {n|loop|loops}', { n });
/** "800 m", "12.5 km". */
export const distanceText = (meters: number) => formatDistance(meters, locale());

/** How far it was, and the loops there were: "976 m · 1 loop". */
export const howFar = (w: Walk) => distanceText(w.meters) + (w.loops ? ` · ${loopsText(w.loops)}` : '');

/** Your place on a neighbourhood's leaderboard, or null if you aren't on it. (No neighbourhood known here: it ranks the area around you.) */
export function placeText({ you, area }: Pick<Leaderboard, 'you' | 'area'>): string | null {
  if (!you?.rank) return null;
  return area?.id ? t('You’re #{rank} in your neighborhood', { rank: you.rank }) : t('You’re #{rank} around here', { rank: you.rank });
}
