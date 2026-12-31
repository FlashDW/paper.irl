import type { LostPiece } from '../../shared/alerts';
import { TEAM_COLORS, type EditTuple, type Team } from '../../shared/protocol';
import { planReplay, type ReplayPlan } from '../../shared/replay';
import type { CellBox } from './loops';

/**
 * Your land being taken, played on the map after tapping the alert about it, with the time-lapse's own
 * player: the map as it is, with the pixels you lost still yours, which then turn the color of whoever took
 * them, in the order they did. It has no times: the server doesn't tell them.
 */

/** Pieces of land up to this many pixels apart are one place, and farther ones if the place is as big as that. */
const NEAR = 60;

/** Where it happened: the pixels round (x, y) and all that were taken near them, or near those. The rest was somewhere else. */
export function lossPlace(pieces: LostPiece[], { x, y }: { x: number; y: number }): { box: CellBox; pieces: LostPiece[] } | null {
  const boxes = pieces.map(({ runs }) => {
    const b: CellBox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let k = 0; k < runs.length; k += 3) grow(b, { x0: runs[k + 1], y0: runs[k], x1: runs[k + 2], y1: runs[k] });
    return b;
  });
  if (!boxes.length) return null;
  const here = { x0: x, y0: y, x1: x, y1: y };
  const box = { ...boxes.reduce((a, b) => (gap(b, here) < gap(a, here) ? b : a)) };
  const near = new Set<number>();
  for (let more = true; more; ) {
    more = false;
    for (const [i, b] of boxes.entries()) {
      if (near.has(i) || gap(b, box) > Math.max(NEAR, box.x1 - box.x0, box.y1 - box.y0)) continue;
      near.add(i);
      grow(box, b);
      more = true;
    }
  }
  return { box: { x0: box.x0 - 1, y0: box.y0 - 1, x1: box.x1 + 1, y1: box.y1 + 1 }, pieces: pieces.filter((_, i) => near.has(i)) };
}

function grow(a: CellBox, b: CellBox) {
  a.x0 = Math.min(a.x0, b.x0);
  a.y0 = Math.min(a.y0, b.y0);
  a.x1 = Math.max(a.x1, b.x1);
  a.y1 = Math.max(a.y1, b.y1);
}
/** How far apart two boxes are, across or down (0: they touch). */
const gap = (a: CellBox, b: CellBox) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);

/**
 * How it plays in a part of the map, in squares of `step` pixels a side: the plan, and what the map shows
 * before it (`now`: what has been drawn there, as the time-lapse has it).
 */
export function lossPlan(pieces: LostPiece[], area: CellBox, step: number, mine: Team, now: EditTuple[]): { plan: ReplayPlan; before: EditTuple[] } {
  const square = (v: number) => Math.floor(v / step);
  const [left, top, right, bottom] = [area.x0, area.y0, area.x1, area.y1].map(square);
  const seen = new Set<number>();
  const lost: EditTuple[] = [];
  for (const [i, { team, loop, runs }] of pieces.entries()) {
    for (let k = 0; k < runs.length; k += 3) {
      const y = square(runs[k]);
      if (y < top || y > bottom) continue;
      for (let x = Math.max(left, square(runs[k + 1])); x <= Math.min(right, square(runs[k + 2])); x++) {
        const key = y * 2 ** 26 + x;
        if (seen.has(key)) continue; // (taken twice, with you taking it back in between; or in a square with another)
        seen.add(key);
        // (The time is only for the plan: which piece it was.)
        lost.push(loop ? [x, y, TEAM_COLORS[team], i, 1] : [x, y, TEAM_COLORS[team], i]);
      }
    }
  }
  return { plan: planReplay(lost), before: [...now, ...lost.map(([x, y]): EditTuple => [x, y, TEAM_COLORS[mine], 0])] };
}
