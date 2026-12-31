import type { Span } from '../shared/grid.js';
import type { FillEvent } from '../shared/protocol.js';
import { BLOCK, BLOCK_SHIFT, blockXY, eachRun } from './blocks.js';
import type { Store } from './db.js';

/** What a loop surrounded is told in at most this many squares a side: a bigger one in bigger squares... */
const SIDE = 512;
/** ...and in at most this many runs of them. */
const MOST_RUNS = 4000;

/**
 * What was drawn already where a loop is about to be filled in (call it before its pixels are): the
 * player's map shows that until the color floods in, also when it plays the loop again later. Nothing
 * there: undefined.
 */
export function lookBefore(store: Store, spans: Span[]): FillEvent['before'] {
  if (!spans.length) return undefined;
  const y0 = spans[0][0], y1 = spans[spans.length - 1][0];
  let x0 = Infinity, x1 = -Infinity;
  for (const [, a, b] of spans) {
    if (a < x0) x0 = a;
    if (b > x1) x1 = b;
  }
  const blocks = store.blocks(x0, y0, x1, y1, true);
  if (!blocks.length) return undefined;
  let shift = 0;
  while (Math.max(x1 - x0, y1 - y0) >> shift >= SIDE) shift++;
  for (; ; shift++) {
    const left = x0 >> shift, top = y0 >> shift;
    const w = (x1 >> shift) - left + 1, h = (y1 >> shift) - top + 1;
    // The squares that are inside the loop, at least in part...
    const inside = new Uint8Array(w * h);
    let row = -1, from = -1, to = -1;
    for (const [y, a, b] of spans) {
      const r = ((y >> shift) - top) * w, f = r + (a >> shift) - left, t = r + (b >> shift) - left;
      if (r === row && f >= from && t <= to) continue; // (in a big one, many rows of pixels are the same row of squares)
      inside.fill(1, f, t + 1);
      [row, from, to] = [r, f, t];
    }
    // ...and what is drawn in them.
    const team = new Uint8Array(w * h);
    for (const { id, data } of blocks) {
      const { bx, by } = blockXY(id);
      eachRun(data!, (start, length, code) => {
        if (!code) return;
        // Row by row through the run.
        for (let k = start; k < start + length; ) {
          const col = k & (BLOCK - 1);
          const n = Math.min(start + length - k, BLOCK - col);
          const y = by * BLOCK + (k >> BLOCK_SHIFT);
          const a = Math.max(x0, bx * BLOCK + col), b = Math.min(x1, bx * BLOCK + col + n - 1);
          if (y >= y0 && y <= y1 && a <= b) {
            const r = ((y >> shift) - top) * w - left;
            team.fill(code, r + (a >> shift), r + (b >> shift) + 1);
          }
          k += n;
        }
      });
    }
    const runs: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; ) {
        const i = y * w + x;
        const code = inside[i] ? team[i] : 0;
        let end = x + 1;
        if (code) {
          while (end < w && inside[y * w + end] && team[y * w + end] === code) end++;
          runs.push(top + y, left + x, left + end - 1, code);
        }
        x = end;
      }
    }
    if (!runs.length) return undefined;
    if (runs.length <= MOST_RUNS * 4) return { step: 2 ** shift, runs };
  }
}
