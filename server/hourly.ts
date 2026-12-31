import type { EditTuple } from '../shared/protocol.js';
import { LAPSE_HOUR_MS as HOUR } from '../shared/replay.js';

/**
 * The time-lapse tells what was drawn to the hour and no finer, so nobody can follow a player with it:
 * not when they passed a place, nor which way they went. Of an hour it only has what it left on the map,
 * and the order that plays in comes from where the pixels are, never from when they were drawn.
 */
export const hourOf = (t: number) => Math.floor(t / HOUR);

/**
 * Within their hour, the pixels of trails come first, all over the place, and then the loops, each in one go.
 * They get their place by a few made-up seconds after the hour, which is also what installed versions play
 * them by. (So version 1.0 doesn't take a trail for a loop: it does with pixels of the same moment that hold a
 * 2 × 2 square.) The gap is for the versions before 1.6, where a loop floods in from a trail's pixel that comes
 * just before it, if one is near: this way it's from the middle.
 */
const TRAILS_MS = 10_000;
const LOOPS_FROM = 20_000;
const LOOPS_MS = 10_000;
/** What a loop filled in is still one if it's this near: a trail inside it that was there before parts it. */
const NEAR = 2;

/** A number from 0 up to 1 for a place: looks random, but is always the same. */
function scatter(x: number, y: number): number {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y ^ 0x5bd1e995, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/**
 * Goes through `n` changes, in the order they were made: which square each is in (of so many), when it
 * was, and which team drew. `tell` hears of each square that another team held at the end of an hour than
 * at the end of the one before, with the change that did it, and stops it all by returning false.
 */
export function eachHour(
  n: number,
  squares: number,
  square: (k: number) => number,
  when: (k: number) => number,
  team: (k: number) => number,
  tell: (k: number, hour: number) => boolean,
): void {
  /** Per square, who held it at the end of the hour before (0: nobody), and its change in this one (0: none, or 1 more). */
  const held = new Int32Array(squares), change = new Int32Array(squares);
  let changed: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = square(k), before = change[i];
    if (!before) changed.push(i);
    if (!before || team(before - 1) !== team(k)) change[i] = k + 1;
    if (k + 1 < n && hourOf(when(k + 1)) === hourOf(when(k))) continue;
    for (const i of changed) {
      const c = change[i] - 1;
      change[i] = 0;
      if (held[i] === team(c)) continue;
      held[i] = team(c);
      if (!tell(c, hourOf(when(k)))) return;
    }
    changed = [];
  }
}

/** Changes in the order they were made, as they are told: by the hour, in the order they play. */
export function toHours(changes: EditTuple[]): EditTuple[] {
  const places = new Map<number, number>();
  const place = changes.map(([x, y]) => {
    const key = y * 2 ** 26 + x;
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key)!;
  });
  const told: EditTuple[] = [];
  eachHour(changes.length, places.size, (k) => place[k], (k) => changes[k][3], (k) => changes[k][2], (k, hour) => {
    const [x, y, color, , fill] = changes[k];
    told.push(fill ? [x, y, color, hour * HOUR, 1] : [x, y, color, hour * HOUR]);
    return true;
  });
  return inOrder(told);
}

/** Puts changes that have the hour as their time in the order they play in, and gives them the times for it. */
export function inOrder(edits: EditTuple[]): EditTuple[] {
  const loops = new Map<string, EditTuple[]>();
  for (const e of edits) {
    if (!e[4]) {
      e[3] += Math.floor(scatter(e[0], e[1]) * TRAILS_MS);
      continue;
    }
    const key = `${e[3]}:${e[2]}`;
    const list = loops.get(key);
    if (list) list.push(e);
    else loops.set(key, [e]);
  }
  for (const cells of loops.values()) timeLoops(cells);
  return edits.sort((a, b) => a[3] - b[3] || a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
}

/** Tells one team's loops of an hour apart by where they are, and gives each a time of its own. */
function timeLoops(cells: EditTuple[]) {
  cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  // Rows of cells side by side, from the top left, and for each the first one of what it belongs to.
  const rows: { y: number; a: number; b: number; end: number }[] = [];
  for (let i = 0; i < cells.length; i++) {
    const [x, y] = cells[i], last = rows[rows.length - 1];
    if (last && last.y === y && x <= last.b + 1) [last.b, last.end] = [x, i + 1];
    else rows.push({ y, a: x, b: x, end: i + 1 });
  }
  const first = rows.map((_, i) => i);
  const root = (i: number) => {
    while (first[i] !== i) i = first[i] = first[first[i]];
    return i;
  };
  const join = (i: number, j: number) => {
    const [a, b] = [root(i), root(j)];
    first[Math.max(a, b)] = Math.min(a, b);
  };
  for (let i = 1; i < rows.length; i++) if (rows[i].y === rows[i - 1].y && rows[i].a - rows[i - 1].b <= NEAR) join(i - 1, i);
  for (let down = 1; down <= NEAR; down++) {
    for (let i = 0, j = 0; i < rows.length && j < rows.length; ) {
      const [r, s] = [rows[i], rows[j]];
      const dy = s.y - r.y - down;
      if (!dy && s.a - r.b <= NEAR && r.a - s.b <= NEAR) join(i, j);
      if (dy < 0 || (!dy && s.b < r.b)) j++;
      else i++;
    }
  }
  for (let i = 0, k = 0; i < rows.length; i++) {
    const { a, y } = rows[root(i)];
    const t = LOOPS_FROM + Math.floor(scatter(a, y) * LOOPS_MS);
    for (; k < rows[i].end; k++) cells[k][3] += t;
  }
}
