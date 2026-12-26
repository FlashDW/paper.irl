import type { Cell, Span } from './grid.js';

/**
 * The shape of what a player drew since they pressed Start: their trail, and what their loops filled
 * in. The server keeps it while they draw, for the picture they can share after (client/src/
 * drawingPicture.ts). It is only a shape: nothing in it says where in the world it is.
 */

/** A shape has at most this many blocks a side. */
export const SHAPE_SIDE = 128;

const INSIDE = 1, TRAIL = 2;
/** How a block is written in `rows` (see DrawingShape.rows): nothing there, filled in, or the trail. */
export const SHAPE_EMPTY = '.', SHAPE_INSIDE = 'o', SHAPE_TRAIL = '#';

/**
 * A shape that grows: it starts out with a block for each pixel, and when it gets too big for that,
 * its blocks become twice as wide, so it never takes more memory, however long the trip.
 */
export class DrawingShape {
  /** Each block is 2^shift pixels a side. */
  private shift = 0;
  /** The blocks, row by row, from this one on (in blocks of the grid). */
  private left = 0;
  private top = 0;
  private blocks = new Uint8Array(SHAPE_SIDE * SHAPE_SIDE);
  /** The pixels it reaches to. */
  private x0 = Infinity;
  private y0 = Infinity;
  private x1 = -Infinity;
  private y1 = -Infinity;

  /** The player passed these pixels. */
  addTrail(cells: Cell[]) {
    if (!cells.length) return;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of cells) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    this.reach(x0, y0, x1, y1);
    for (const { x, y } of cells) this.blocks[((y >> this.shift) - this.top) * SHAPE_SIDE + (x >> this.shift) - this.left] |= TRAIL;
  }

  /** A loop filled these in: runs of pixels, each [y, first x, last x], in order of rows. */
  addInside(spans: Span[]) {
    if (!spans.length) return;
    let [x0, x1] = [Infinity, -Infinity];
    for (const [, a, b] of spans) {
      x0 = Math.min(x0, a);
      x1 = Math.max(x1, b);
    }
    this.reach(x0, spans[0][0], x1, spans[spans.length - 1][0]);
    let [lastRow, lastA, lastB] = [-1, -1, -1];
    for (const [y, a, b] of spans) {
      const row = ((y >> this.shift) - this.top) * SHAPE_SIDE;
      const from = row + (a >> this.shift) - this.left, to = row + (b >> this.shift) - this.left;
      // (In a big one, many rows of pixels are the same row of blocks.)
      if (row === lastRow && from >= lastA && to <= lastB) continue;
      for (let i = from; i <= to; i++) this.blocks[i] |= INSIDE;
      [lastRow, lastA, lastB] = [row, from, to];
    }
  }

  /** Makes room for the pixels from (x0, y0) to (x1, y1). */
  private reach(x0: number, y0: number, x1: number, y1: number) {
    this.x0 = Math.min(this.x0, x0);
    this.y0 = Math.min(this.y0, y0);
    this.x1 = Math.max(this.x1, x1);
    this.y1 = Math.max(this.y1, y1);
    const blocks = (from: number, to: number, shift: number) => (to >> shift) - (from >> shift) + 1;
    let shift = this.shift;
    while (blocks(this.x0, this.x1, shift) > SHAPE_SIDE || blocks(this.y0, this.y1, shift) > SHAPE_SIDE) shift++;
    const inside = (from: number, to: number, start: number) => from >> shift >= start && to >> shift < start + SHAPE_SIDE;
    if (shift === this.shift && inside(this.x0, this.x1, this.left) && inside(this.y0, this.y1, this.top)) return;
    // The blocks move over (into bigger ones), with room left on every side.
    const start = (from: number, to: number) => (from >> shift) - ((SHAPE_SIDE - blocks(from, to, shift)) >> 1);
    const left = start(this.x0, this.x1), top = start(this.y0, this.y1);
    const moved = new Uint8Array(SHAPE_SIDE * SHAPE_SIDE);
    const by = shift - this.shift;
    for (let i = 0; i < this.blocks.length; i++) {
      if (!this.blocks[i]) continue;
      const x = (((i % SHAPE_SIDE) + this.left) >> by) - left;
      const y = ((Math.floor(i / SHAPE_SIDE) + this.top) >> by) - top;
      moved[y * SHAPE_SIDE + x] |= this.blocks[i];
    }
    this.blocks = moved;
    this.shift = shift;
    this.left = left;
    this.top = top;
  }

  /** The shape, row by row from the top, with nothing around it: a character for each block. */
  rows(): string[] {
    const rows: string[] = [];
    for (let y = this.y0 >> this.shift; this.y0 <= this.y1 && y <= this.y1 >> this.shift; y++) {
      let row = '';
      for (let x = this.x0 >> this.shift; x <= this.x1 >> this.shift; x++) {
        const b = this.blocks[(y - this.top) * SHAPE_SIDE + x - this.left];
        row += b & TRAIL ? SHAPE_TRAIL : b & INSIDE ? SHAPE_INSIDE : SHAPE_EMPTY;
      }
      rows.push(row);
    }
    return rows;
  }
}
