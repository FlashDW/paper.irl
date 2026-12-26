import { formatDistance } from '../../shared/levels';
import type { Walk } from './trip';

/** "1 pixel", "1,284 pixels". */
export const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/** How far it was, and the loops there were: "976 m · 1 loop". */
export const howFar = (w: Walk) => formatDistance(w.meters) + (w.loops ? ` · ${plural(w.loops, 'loop')}` : '');
