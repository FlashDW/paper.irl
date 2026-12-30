import { useLayoutEffect, useRef } from 'react';
import { SHAPE_INSIDE, SHAPE_TRAIL } from '../../shared/drawing';
import { colorToHex } from '../../shared/grid';
import { TEAM_COLORS, TEAM_NAMES, type Team } from '../../shared/protocol';
import { t } from './lang';
import { howFar, pixelsText } from './text';
import type { Walk } from './trip';

/**
 * The picture of a drawing that players can share: its shape in their team's color, as pixels on
 * graph paper, and how much it was. There is no map in it and no place name: it doesn't say where
 * they were.
 */

/** 4 by 5: as tall as a picture can be without being cropped in most apps. */
const W = 1080, H = 1350, MARGIN = 76;
/** Where the shape goes, and how big a block of it can get (a few pixels alone shouldn't fill it). */
const AREA = { x: MARGIN, y: 196, w: W - 2 * MARGIN, h: 740 };
const BLOCK_MAX = 72;
/** The lines of the paper are at least this far apart. */
const LINES_MIN = 24;
const FONT = "'Inter', ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
const PAPER = '#fdfcf8', LINE = '#ecebe4', INK = '#1a1a1a', INK_2 = '#5c5c5c';

/** The team's color, and a lighter one for what the loops filled in. */
export function shapeColors(team: Team) {
  const c = TEAM_COLORS[team];
  const light = (v: number) => Math.round(v + (255 - v) * 0.5);
  return { trail: colorToHex(c), inside: colorToHex((light(c >> 16) << 16) | (light((c >> 8) & 255) << 8) | light(c & 255)) };
}

/** Draws a shape (see shared/drawing.ts) with its top left corner here, `block` pixels a block. */
export function paintShape(ctx: CanvasRenderingContext2D, rows: string[], team: Team, block: number, left = 0, top = 0) {
  const colors = shapeColors(team);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (row[x] === SHAPE_TRAIL || row[x] === SHAPE_INSIDE) {
        ctx.fillStyle = row[x] === SHAPE_TRAIL ? colors.trail : colors.inside;
        ctx.fillRect(left + x * block, top + y * block, (end - x) * block, block);
      }
      x = end;
    }
  });
}

/** A shape, small (an empty square of paper until there is one). */
export function DrawingThumb({ rows, team }: { rows: string[] | null; team: Team }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (rows && ctx) paintShape(ctx, rows, team, 1); // (setting its size has cleared it)
  }, [rows, team]);
  return <canvas ref={canvas} className="drawing-thumb" width={rows?.[0].length ?? 1} height={rows?.length ?? 1} aria-hidden />;
}

/** The game's logo (as in icons.tsx). */
function paintLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const s = size / 3;
  const squares: [number, number, string][] = [[0, 0, '#e53935'], [2, 0, '#f2c200'], [1, 1, INK], [0, 2, '#2e9d48'], [2, 2, '#1e6fe5']];
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  for (const [cx, cy, color] of squares) {
    ctx.fillStyle = color;
    ctx.fillRect(x + cx * s, y + cy * s, s, s);
  }
}

export function drawingPicture({ rows, team, username, walk }: { rows: string[]; team: Team; username: string; walk: Walk }): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  // The paper's lines run along the blocks of the shape.
  const wide = rows[0].length, tall = rows.length;
  const block = Math.max(1, Math.min(BLOCK_MAX, Math.floor(AREA.w / wide), Math.floor(AREA.h / tall)));
  const left = Math.round(AREA.x + (AREA.w - wide * block) / 2), top = Math.round(AREA.y + (AREA.h - tall * block) / 2);
  const gap = block * Math.ceil(LINES_MIN / block);
  ctx.fillStyle = LINE;
  for (let x = left % gap; x < W; x += gap) ctx.fillRect(x - 1, 0, 2, H);
  for (let y = top % gap; y < H; y += gap) ctx.fillRect(0, y - 1, W, 2);
  paintShape(ctx, rows, team, block, left, top);

  /** Writes a line, smaller if it is too long for the room there is. */
  const write = (text: string, x: number, y: number, weight: number, size: number, color: string, room = W - 2 * MARGIN) => {
    do ctx.font = `${weight} ${size}px ${FONT}`;
    while (ctx.measureText(text).width > room && (size -= 2) > 12);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  ctx.textBaseline = 'alphabetic';
  paintLogo(ctx, MARGIN, 72, 66);
  write('Paper.irl', MARGIN + 88, 122, 750, 52, INK);
  ctx.textAlign = 'right';
  write(username, W - MARGIN, 120, 600, 42, INK_2, 480);
  ctx.textAlign = 'left';

  write(pixelsText(walk.painted), MARGIN - 5, 1106, 800, 128, INK);
  write(t('of the real world, colored in for Team {team}', { team: t(TEAM_NAMES[team]) }), MARGIN, 1178, 500, 44, INK_2);
  write(howFar(walk), MARGIN, 1262, 700, 48, INK);
  return canvas;
}
