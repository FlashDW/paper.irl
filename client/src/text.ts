import { formatDistance } from '../../shared/levels';
import { locale, t } from './lang';
import type { Walk } from './trip';

/** "1,284", the way of the language shown. */
export const num = (n: number) => n.toLocaleString(locale());
/** "1 pixel", "1,284 pixels". */
export const pixelsText = (n: number) => t('{n} {n|pixel|pixels}', { n });
export const loopsText = (n: number) => t('{n} {n|loop|loops}', { n });
/** "800 m", "12.5 km". */
export const distanceText = (meters: number) => formatDistance(meters, locale());

/** How far it was, and the loops there were: "976 m · 1 loop". */
export const howFar = (w: Walk) => distanceText(w.meters) + (w.loops ? ` · ${loopsText(w.loops)}` : '');
