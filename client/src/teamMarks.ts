import { addProtocol, type ExpressionSpecification, type Map as MLMap } from 'maplibre-gl';
import { CLEAR_COLORS, TEAM_COLORS, TEAMS, type Team } from '../../shared/protocol';
import { teamHex } from './teamColors';

/**
 * What color-blind mode adds to the map (see teamColors.ts): each team's shape in the middle of its
 * pixels, once they are big enough; the same shapes spread over the areas of an open leaderboard; and
 * the zoomed-out view, which the server draws in the usual colors, recolored here on the phone.
 */

/** The team a feature is for (`t`), as a color. */
export const teamFill = (): ExpressionSpecification =>
  ['match', ['get', 't'], ...TEAMS.flatMap((t) => [t, teamHex(t)]), '#888888'] as unknown as ExpressionSpecification;

/** The pictures' size. (Drawn smaller, down to 8 px: see `sizes`.) */
const PX = 128;

/** A team's shape in the middle of a square, `size` of it wide. The same as in the lists (.team-dot in styles.css). */
function shape(team: Team, size: number, color: string): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const g = canvas.getContext('2d')!;
  const c = PX / 2;
  const r = (PX * size) / 2;
  g.fillStyle = color;
  g.beginPath();
  if (team === 'green') g.arc(c, c, r, 0, 2 * Math.PI);
  else if (team === 'blue') g.rect(c - r * 0.9, c - r * 0.9, r * 1.8, r * 1.8);
  else {
    // Yellow: a square on its corner. Red: a triangle, pointing up.
    const points = team === 'yellow' ? [[0, -1.2], [1.2, 0], [0, 1.2], [-1.2, 0]] : [[0, -1.05], [1.12, 0.88], [-1.12, 0.88]];
    for (const [x, y] of points) g.lineTo(c + x * r, c + y * r);
  }
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, PX, PX);
}

/** The map zooms (whole numbers) at which a pixel is so many screen pixels wide, for a grid level. */
const sizes = (level: number): [zoom: number, px: number][] => [8, 16, 32, 64, 128].map((px) => [level - 9 + Math.log2(px), px]);

/** The shapes show inside the pixels from this zoom on. */
export const marksMinZoom = (level: number) => level - 5.5;

/** The shape inside each pixel of the team a feature is for. */
export function pixelMarks(level: number): ExpressionSpecification {
  const name = (px: number) => ['concat', `mark-${px}-`, ['get', 't']];
  const [first, ...rest] = sizes(level);
  return ['step', ['zoom'], name(first[1]), ...rest.flatMap(([zoom, px]) => [zoom, name(px)])] as unknown as ExpressionSpecification;
}

/** The shape of the team holding the most pixels in an area, all over it. */
export const areaMarks: ExpressionSpecification = ['concat', 'mark-area-', ['get', 't']];

/** Gives the map the shapes' pictures. */
export function addMarks(m: MLMap, level: number) {
  for (const t of TEAMS) {
    // Light on the dark colors, dark on the light ones.
    const inside = shape(t, 0.42, t === 'red' || t === 'blue' ? 'rgba(255, 255, 255, 0.68)' : 'rgba(0, 0, 0, 0.5)');
    for (const [, px] of sizes(level)) m.addImage(`mark-${px}-${t}`, inside, { pixelRatio: PX / px });
    m.addImage(`mark-area-${t}`, shape(t, 0.42, teamAreaMark(t)), { pixelRatio: PX / 14 });
  }
}

/** The shapes over an area are in its team's color, darker for the light ones so they show on them. */
const teamAreaMark = (t: Team) => ({ red: '#a11d15', blue: '#0e3a84', green: '#1d7a4c', yellow: '#8a6d00' })[t];

/** A color as a picture holds it: a pixel's red, green, blue and opacity, a byte each, as one number. */
const pixelOf = (c: number) => new Uint32Array(new Uint8Array([c >> 16, (c >> 8) & 255, c & 255, 255]).buffer)[0];
/** Each usual color, and what color-blind mode shows instead. */
const CLEAR = new Map(TEAMS.map((t) => [pixelOf(TEAM_COLORS[t]), pixelOf(CLEAR_COLORS[t])]));

/** (A phone may show a picture's colors a shade off: then it's the team whose color is closest.) */
function clearPixel(px: number): number {
  const known = CLEAR.get(px);
  if (known !== undefined) return known;
  const [r, g, b] = new Uint8Array(new Uint32Array([px]).buffer);
  const far = (t: Team) => Math.hypot((TEAM_COLORS[t] >> 16) - r, ((TEAM_COLORS[t] >> 8) & 255) - g, (TEAM_COLORS[t] & 255) - b);
  const team = TEAMS.reduce((best, t) => (far(t) < far(best) ? t : best));
  const clear = pixelOf(CLEAR_COLORS[team]);
  CLEAR.set(px, clear);
  return clear;
}

/** The address of a map tile to be recolored (see below). */
export const recolored = (tileUrl: string) => `recolor://${tileUrl}`;

addProtocol('recolor', async ({ url }, abort) => {
  const r = await fetch(url.slice('recolor://'.length), { signal: abort.signal });
  if (!r.ok) throw new Error(`Map tile: ${r.status}`);
  const tile = await createImageBitmap(await r.blob());
  const canvas = document.createElement('canvas');
  canvas.width = tile.width;
  canvas.height = tile.height;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(tile, 0, 0);
  const picture = g.getImageData(0, 0, tile.width, tile.height);
  const px = new Uint32Array(picture.data.buffer);
  for (let i = 0; i < px.length; i++) if (px[i]) px[i] = clearPixel(px[i]); // (0: nothing drawn there)
  return { data: await createImageBitmap(picture) };
});
