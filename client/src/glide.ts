import type { Cell } from '../../shared/grid';

/**
 * Drawing that moves smoothly: the phone says where it is about once a second, and between two of those
 * your dot (with the map, while it follows you) glides on at an even pace, and the pixels it draws grow
 * in as it gets to them. (See CanvasMap.setMe. Only how it looks: the server says what is drawn.)
 */

/** A place on the grid (in pixels; a pixel's middle is at + 0.5). */
export interface Spot {
  x: number;
  y: number;
}

/** A glide takes this long, whatever the time between locations (ms). */
const LEAST_MS = 300;
const MOST_MS = 1500;
/** Locations further apart than this don't say how often they come. */
const LONG_GAP_MS = 4000;

/** Goes from place to place, always on from where it is. */
export class Glide {
  private from: Spot | null = null;
  private to: Spot | null = null;
  private start = 0;
  private ms = 0;
  private last = -Infinity;
  /** About how often locations come (ms). */
  private every = 1000;

  /** Where it's going, or is. */
  get target() {
    return this.to;
  }

  /** There at once (null: nowhere). */
  jump(to: Spot | null) {
    this.from = this.to = to;
    this.ms = 0;
  }

  /** Off to the next place, to be there about when the one after it is known. */
  go(to: Spot, now: number) {
    const gap = now - this.last;
    this.last = now;
    if (gap < LONG_GAP_MS) this.every += (gap - this.every) * 0.4;
    if (!this.to) return this.jump(to);
    this.from = this.at(now);
    this.to = to;
    this.start = now;
    // (A little longer than that: arriving early and waiting would be a stop at each of them.)
    this.ms = Math.max(LEAST_MS, Math.min(MOST_MS, this.every * 1.1));
  }

  at(now: number): Spot | null {
    const { from, to } = this;
    if (!from || !to) return null;
    const p = this.ms ? Math.max(0, Math.min(1, (now - this.start) / this.ms)) : 1;
    return p === 1 ? to : { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p };
  }

  /** How long until it's there (ms). */
  left(now: number) {
    return Math.max(0, this.start + this.ms - now);
  }

  /**
   * How long from now (ms) until it has come as far as each of these pixels of a line drawn from `a` to
   * where it's going (0: it has already).
   */
  reaches(a: Spot, cells: Cell[], now: number): number[] {
    const { from, to } = this;
    if (!from || !to) return cells.map(() => 0);
    const [dx, dy] = [to.x - a.x, to.y - a.y];
    const far = dx * dx + dy * dy;
    /** How much of the line is behind it as it sets off. */
    const behind = far ? Math.max(0, Math.min(1, ((from.x - a.x) * dx + (from.y - a.y) * dy) / far)) : 1;
    return entries(a, to, cells).map((p) => (p <= behind ? 0 : Math.max(0, this.start + (this.ms * (p - behind)) / (1 - behind) - now)));
  }
}

/** How far along (0 to 1) the straight way from a to b each pixel of the line between them is entered. */
export function entries(a: Spot, b: Spot, cells: Cell[]): number[] {
  const steps = cells.length * 16;
  const at = new Map<string, number>();
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const key = `${Math.floor(a.x + (b.x - a.x) * p)}:${Math.floor(a.y + (b.y - a.y) * p)}`;
    if (!at.has(key)) at.set(key, p);
  }
  // (The line has pixels at its corners that the straight way misses: those come with the next one.)
  const out: number[] = [];
  let next = 1;
  for (let i = cells.length - 1; i >= 0; i--) out[i] = next = Math.min(next, at.get(`${cells[i].x}:${cells[i].y}`) ?? next);
  return out;
}

/** Corners of a rectangle on the grid that are rounded: top left, top right, bottom right, bottom left. */
export type Corners = [boolean, boolean, boolean, boolean];
/** How round an outer corner of a team's land is (in pixels of the map). */
export const ROUND = 0.3;
/** Points on a rounded corner. */
const BENDS = 5;

/** The outline of a rectangle on the grid, some of its corners rounded: x, y pairs, closed. */
export function outline(x: number, y: number, w: number, h: number, round: Corners, r = ROUND): [number, number][] {
  const ring: [number, number][] = [];
  const corners: [cx: number, cy: number, ix: number, iy: number][] = [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x + w, y + h, -1, -1],
    [x, y + h, 1, -1],
  ];
  corners.forEach(([cx, cy, ix, iy], k) => {
    if (!round[k] || r <= 0) return ring.push([cx, cy]);
    // A quarter of a circle, clockwise like the rest.
    const [mx, my] = [cx + ix * r, cy + iy * r];
    for (let i = 0; i < BENDS; i++) {
      const a = ((k + 2 + i / (BENDS - 1)) * Math.PI) / 2;
      ring.push([mx + r * Math.cos(a), my + r * Math.sin(a)]);
    }
  });
  ring.push(ring[0]);
  return ring;
}

/**
 * Which corners of a rectangle of pixels are outer corners of what is drawn: with nothing next to them.
 * `at` says what a pixel shows (0: not drawn).
 */
export function outerCorners(x: number, y: number, w: number, h: number, at: (x: number, y: number) => number): Corners {
  const free = (cx: number, cy: number, dx: number, dy: number) => !at(cx + dx, cy) && !at(cx, cy + dy) && !at(cx + dx, cy + dy);
  const right = x + w - 1, low = y + h - 1;
  return [free(x, y, -1, -1), free(right, y, 1, -1), free(right, low, 1, 1), free(x, low, -1, 1)];
}

/** Quick at first, easing in to rest. */
export const settleIn = (p: number) => 1 - (1 - Math.max(0, Math.min(1, p))) ** 3;

/**
 * A pixel growing in, `p` of the way (0 to 1): from the side it was entered by (`dx`, `dy`: the step to
 * it from the pixel before, 0 and 0: from its middle).
 */
export function growing(c: Cell, dx: number, dy: number, p: number, round: Corners): [number, number][] {
  if (!dx && !dy) return outline(c.x + (1 - p) / 2, c.y + (1 - p) / 2, p, p, round, ROUND * p);
  // (It overlaps the pixel before a little: that one's corners were round until now.)
  const long = p + ROUND;
  const lead: Corners = [dx < 0 || dy < 0, dx > 0 || dy < 0, dx > 0 || dy > 0, dx < 0 || dy > 0];
  const corners = lead.map((l, k) => l && round[k]) as Corners;
  const x = dx > 0 ? c.x - ROUND : dx < 0 ? c.x + 1 - p : c.x;
  const y = dy > 0 ? c.y - ROUND : dy < 0 ? c.y + 1 - p : c.y;
  return outline(x, y, dx ? long : 1, dy ? long : 1, corners);
}
