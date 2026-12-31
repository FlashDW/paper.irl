import { CHUNK_SIZE } from '../shared/grid.js';
import { TEAM_COLORS, teamOfCode, type EditTuple } from '../shared/protocol.js';
import { BLOCK_ROW, Reader } from './blocks.js';
import { LAPSE_HOUR_MS } from '../shared/replay.js';
import type { Store, StrokeRow } from './db.js';

/**
 * The time-lapse of any part of the map, up to the whole world: zoomed out, its history in squares of
 * `step` × `step` pixels, each in the color of the newest pixel drawn in it (as on the zoomed-out map
 * tiles: see tiles.ts). A square's history is only the times it changed color, so however much was drawn,
 * it comes down to what can be seen. If that's still a lot, the squares get bigger.
 *
 * All of the history may have to be read for it. That goes a slice at a time, one time-lapse after
 * another, so the game stays quick for everyone meanwhile.
 */
export interface LapseArea {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** A power of two. */
  step: number;
}
export interface Lapse {
  /** In squares: x and y count them from the grid's top left. */
  edits: EditTuple[];
  step: number;
}

/** The game goes on after each slice this long (ms). */
const SLICE_MS = 8;
/** Strokes read at a time. */
const PAGE = 100;
/**
 * Taller areas than this many chunks are read stroke by stroke, not row by row of chunks. (So are squares
 * bigger than a chunk: which of its chunks was drawn in last shows only in the order they were drawn.)
 */
const MOST_ROWS = 512;
/** One made this recently (ms) is good for whoever asks for the same; so many are kept. */
const KEPT_MS = 30_000;
const KEPT = 8;

const CHUNK_SHIFT = Math.log2(CHUNK_SIZE);

/**
 * What's sent of these changes (oldest first): in the order they were made, but each with only the hour it
 * was made in, so that the time-lapse doesn't tell when someone was where. On top of the hour, each is given
 * a made-up millisecond more than the one before, all of a loop the same: the app tells loops apart by it,
 * and finds the pixel that closed one. (Version 1.0 takes trail pixels of the same moment for a loop if they
 * hold a 2 × 2 square.)
 */
export function toHours(changes: EditTuple[]): EditTuple[] {
  let hour = -1, n = 0;
  return changes.map((e, i) => {
    const [x, y, color, t, fill] = e;
    const before = changes[i - 1];
    const same = fill && before?.[4] && before[3] === t && before[2] === color;
    const h = Math.floor(t / LAPSE_HOUR_MS);
    if (h !== hour) [hour, n] = [h, 0];
    else if (!same) n++;
    const at = h * LAPSE_HOUR_MS + n;
    return fill ? [x, y, color, at, 1] : [x, y, color, at];
  });
}

export class TimeLapses {
  private made = new Map<string, { at: number; lapse: Promise<Lapse> }>();
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private store: Store,
    /** At most this many changes in one. */
    private most: number,
    private stopped: () => boolean = () => false,
  ) {}

  /** The time-lapse of a rectangle of pixels (corners included). */
  of(area: LapseArea): Promise<Lapse> {
    const key = Object.values(area).join(':');
    const before = this.made.get(key);
    if (before && Date.now() - before.at < KEPT_MS) return before.lapse;
    const lapse = this.last.then(() => this.make(area));
    this.last = lapse.catch(() => this.made.delete(key));
    this.made.delete(key);
    this.made.set(key, { at: Date.now(), lapse });
    if (this.made.size > KEPT) this.made.delete(this.made.keys().next().value!);
    return lapse;
  }

  /** Every stroke that may reach into an area, a slice at a time: each chunk's in the order they were begun. */
  private async *strokes({ x0, y0, x1, y1, step }: LapseArea): AsyncGenerator<StrokeRow> {
    const [cx0, cy0, cx1, cy1] = [x0, y0, x1, y1].map((v) => v >> CHUNK_SHIFT);
    let since = performance.now();
    const rest = async () => {
      if (performance.now() - since < SLICE_MS) return;
      await new Promise((res) => setImmediate(res));
      since = performance.now();
    };
    if (cy1 - cy0 >= MOST_ROWS || step > CHUNK_SIZE) {
      for (let id = 0; !this.stopped(); ) {
        const page = this.store.strokesAfter(id, PAGE);
        for (const r of page) {
          const cx = r.chunk % BLOCK_ROW, cy = Math.floor(r.chunk / BLOCK_ROW);
          if (cx >= cx0 && cx <= cx1 && cy >= cy0 && cy <= cy1) yield r;
          id = r.id;
        }
        if (page.length < PAGE) return;
        await rest();
      }
      return;
    }
    for (let cy = cy0; cy <= cy1; cy++) {
      let chunk = cy * BLOCK_ROW + cx0, id = 0;
      for (;;) {
        if (this.stopped()) return;
        const page = this.store.strokesInChunks(chunk, id, cy * BLOCK_ROW + cx1, PAGE);
        for (const r of page) {
          yield r;
          ({ chunk, id } = r);
        }
        await rest();
        if (page.length < PAGE) break;
      }
    }
  }

  private async make(area: LapseArea): Promise<Lapse> {
    let shift = Math.log2(area.step);
    const left = area.x0 >> shift, top = area.y0 >> shift;
    const w = (area.x1 >> shift) - left + 1, h = (area.y1 >> shift) - top + 1;
    // Each time a square was drawn in by another team than the last: which, when, and whether a loop did.
    const at: number[] = [], when: number[] = [], team: number[] = [], fill: boolean[] = [];
    const newest = new Uint8Array(w * h);
    for await (const r of this.strokes(area)) {
      if (!teamOfCode(r.team)) continue;
      const ox = (r.chunk % BLOCK_ROW) * CHUNK_SIZE, oy = Math.floor(r.chunk / BLOCK_ROW) * CHUNK_SIZE;
      const put = (sx: number, sy: number, t: number, inside: boolean) => {
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
        const i = sy * w + sx;
        if (newest[i] === r.team) return;
        newest[i] = r.team;
        at.push(i);
        when.push(t);
        team.push(r.team);
        fill.push(inside);
      };
      const rd = new Reader(r.data);
      if (r.kind === 0) {
        let x = 0, y = 0, t = r.t;
        while (!rd.done) {
          x += rd.svarint();
          y += rd.svarint();
          t += rd.varint() * 100;
          put(((ox + x) >> shift) - left, ((oy + y) >> shift) - top, t, false);
        }
      } else {
        let y = 0;
        while (!rd.done) {
          y += rd.varint();
          const a = rd.varint();
          const b = a + rd.varint();
          const sy = ((oy + y) >> shift) - top;
          for (let sx = ((ox + a) >> shift) - left; sx <= ((ox + b) >> shift) - left; sx++) put(sx, sy, r.t, true);
        }
      }
    }
    const order = inTime(when);
    await new Promise((res) => setImmediate(res));
    // In the order drawn, with bigger squares until it isn't too many.
    for (let bigger = 0; ; bigger++, shift++) {
      const l = area.x0 >> shift, tp = area.y0 >> shift;
      const wide = (area.x1 >> shift) - l + 1;
      const now = new Uint8Array(wide * ((area.y1 >> shift) - tp + 1));
      const all = now.length === 1; // (They can't get any bigger: its newest changes will do.)
      const edits: EditTuple[] = [];
      for (const k of order) {
        const x = (left + (at[k] % w)) >> bigger, y = (top + Math.floor(at[k] / w)) >> bigger;
        const i = (y - tp) * wide + x - l;
        if (now[i] === team[k]) continue;
        now[i] = team[k];
        if (edits.length >= this.most) {
          edits.splice(0, all ? this.most / 2 : edits.length);
          if (!all) break;
        }
        const color = TEAM_COLORS[teamOfCode(team[k])!];
        edits.push(fill[k] ? [x, y, color, when[k], 1] : [x, y, color, when[k]]);
      }
      if (edits.length || !order.length) return { edits: toHours(edits), step: 2 ** shift };
      await new Promise((res) => setImmediate(res));
    }
  }
}

/** The places of these times from the first to the last (equal ones as they come). */
function inTime(when: number[]): number[] {
  if (!when.length) return [];
  let [from, to] = [Infinity, -Infinity];
  for (const t of when) {
    if (t < from) from = t;
    if (t > to) to = t;
  }
  // Each time with its place, as one whole number: a list of those is sorted many times quicker than with a
  // function. (Times are a millisecond apart, or what there's room for.)
  const n = when.length;
  const unit = Math.max(1, Math.ceil(((to - from + 1) * n) / Number.MAX_SAFE_INTEGER));
  const keys = Float64Array.from(when, (t, i) => Math.floor((t - from) / unit) * n + i);
  keys.sort();
  return Array.from(keys, (k) => k % n);
}
