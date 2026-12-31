import type { FillEvent } from '../../shared/protocol';

/**
 * Loops you close, shown whole while they fill in (see CanvasMap.showLoops): which of them go in one
 * view, and what was there before each was filled in.
 */

/** A rectangle of pixels, both corners included. */
export interface CellBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Loops shown together, and the pixels to have in view for them. */
export interface LoopScene {
  loops: FillEvent[];
  box: CellBox;
}

/** The map never moves for a loop with fewer pixels than this: a trail that wobbles closes those all the time. */
export const TINY = 5;
/** Among others in a view, a loop is at least this wide or tall on screen (CSS pixels). */
const LEAST_PX = 56;
/** At most this many views, one after another: the ones with the most filled in. */
export const MOST_SCENES = 4;

/** What a loop filled in and the pixels round it: the loop itself. */
export function loopBox({ spans, step }: Pick<FillEvent, 'spans' | 'step'>): CellBox {
  let x0 = Infinity, x1 = -Infinity;
  for (let k = 0; k < spans.length; k += 3) {
    x0 = Math.min(x0, spans[k + 1]);
    x1 = Math.max(x1, spans[k + 2]);
  }
  return { x0: x0 - 1, y0: spans[0] - 1, x1: x1 + 1, y1: spans[spans.length - 3] + step };
}

const both = (a: CellBox, b: CellBox): CellBox => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});
const within = (a: CellBox, b: CellBox) => a.x0 >= b.x0 && a.y0 >= b.y0 && a.x1 <= b.x1 && a.y1 <= b.y1;
const side = (b: CellBox) => Math.max(b.x1 - b.x0, b.y1 - b.y0) + 1;

/**
 * The views to show loops in, in the order they were closed: as few as leave each of them big enough to
 * see. `room` is the part of the screen that's free (CSS pixels), `most` how big a pixel of the map gets
 * on it. Tiny loops only come along where they are in view anyway.
 */
export function planScenes(loops: FillEvent[], room: { w: number; h: number }, most: number): LoopScene[] {
  /** How big a pixel of the map is with all of `b` in view. */
  const scale = (b: CellBox) => Math.min(most, room.w / (b.x1 - b.x0 + 1), room.h / (b.y1 - b.y0 + 1));
  const shows = (l: FillEvent, b: CellBox) => {
    const own = loopBox(l);
    return side(own) * scale(b) >= Math.min(LEAST_PX, side(own) * scale(own)) - 1e-6;
  };
  const inOrder = loops.filter((l) => l.spans.length >= 3).sort((a, b) => a.id - b.id);
  let scenes: LoopScene[] = [];
  for (const l of inOrder) {
    if (l.count < TINY) continue;
    const last = scenes[scenes.length - 1];
    const box = last && both(last.box, loopBox(l));
    if (last && [...last.loops, l].every((each) => shows(each, box))) {
      last.loops.push(l);
      last.box = box;
    } else scenes.push({ loops: [l], box: loopBox(l) });
  }
  if (scenes.length > MOST_SCENES) {
    const filled = (s: LoopScene) => s.loops.reduce((n, l) => n + l.count, 0);
    const best = new Set([...scenes].sort((a, b) => filled(b) - filled(a)).slice(0, MOST_SCENES));
    scenes = scenes.filter((s) => best.has(s));
  }
  for (const l of inOrder) {
    if (l.count >= TINY) continue;
    const scene = scenes.find((s) => within(loopBox(l), s.box));
    if (scene) scene.loops = [...scene.loops, l].sort((a, b) => a.id - b.id);
  }
  return scenes;
}

/** What a pixel inside a loop showed before it was filled in: its team code (0: not drawn). */
export function lookedLike(before: FillEvent['before']): (x: number, y: number) => number {
  if (!before) return () => 0;
  const { step, runs } = before;
  /** Each row's runs, one after another. */
  const rows = new Map<number, [from: number, to: number]>();
  for (let k = 0; k < runs.length; k += 4) rows.set(runs[k], [rows.get(runs[k])?.[0] ?? k, k + 4]);
  return (x, y) => {
    const row = rows.get(Math.floor(y / step));
    if (!row) return 0;
    const col = Math.floor(x / step);
    for (let k = row[0]; k < row[1]; k += 4) if (col >= runs[k + 1] && col <= runs[k + 2]) return runs[k + 3];
    return 0;
  };
}

const TILE = 256;

/**
 * Takes loops back out of a zoomed-out map tile (its picture, TILE × TILE, a number a pixel): where they
 * were filled in, it shows what was there before. `color`: a team code's color as the picture has it.
 */
export function takeOut(
  px: Uint32Array,
  tile: { z: number; x: number; y: number },
  level: number,
  loops: Pick<FillEvent, 'spans' | 'step' | 'before'>[],
  color: (code: number) => number,
) {
  /** A pixel of the picture is this many of the map's across. */
  const size = 2 ** Math.max(0, level - 8 - tile.z);
  const left = tile.x * TILE * size, top = tile.y * TILE * size;
  const col = (x: number) => Math.floor((x - left) / size), row = (y: number) => Math.floor((y - top) / size);
  /** Calls back for each pixel of the picture that some of the map's touch, with how many of them. */
  const each = (y0: number, y1: number, x0: number, x1: number, at: (i: number, n: number) => void) => {
    for (let r = Math.max(0, row(y0)); r <= Math.min(TILE - 1, row(y1)); r++) {
      const tall = Math.min(y1, top + (r + 1) * size - 1) - Math.max(y0, top + r * size) + 1;
      for (let c = Math.max(0, col(x0)); c <= Math.min(TILE - 1, col(x1)); c++) {
        at(r * TILE + c, tall * (Math.min(x1, left + (c + 1) * size - 1) - Math.max(x0, left + c * size) + 1));
      }
    }
  };
  // (The last loop first: an earlier one inside it was filled in by then.)
  for (const { spans, step, before } of [...loops].reverse()) {
    // Only what is filled in all the way: the loop round it stays.
    const covered = new Uint32Array(TILE * TILE);
    for (let k = 0; k < spans.length; k += 3) each(spans[k], spans[k] + step - 1, spans[k + 1], spans[k + 2], (i, n) => (covered[i] += n));
    const whole = size * size;
    for (let i = 0; i < covered.length; i++) if (covered[i] >= whole) px[i] = 0;
    if (!before) continue;
    const { step: s, runs } = before;
    for (let k = 0; k < runs.length; k += 4) {
      const c = color(runs[k + 3]);
      each(runs[k] * s, (runs[k] + 1) * s - 1, runs[k + 1] * s, (runs[k + 2] + 1) * s - 1, (i) => covered[i] >= whole && (px[i] = c));
    }
  }
}
