import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { headingBeam, teamShape, type Picture } from '../client/src/mapPictures.js';
import { CLEAR_COLORS, TEAM_COLORS, TEAMS, type Team } from '../shared/protocol.js';

/**
 * Color-blind mode's colors, worked out rather than eyeballed: how far apart two colors look to people
 * with each kind of color blindness (Machado, Oliveira & Fernandes, 2009, at full strength; distances
 * in OKLab, ×100). From about 8 on, two colors are easy to tell apart side by side.
 */
type Rgb = [number, number, number];
const SIGHTS: Record<string, Rgb[]> = {
  'red-blind': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'green-blind': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'blue-blind': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
};
const linear = (color: number): Rgb =>
  [color >> 16, (color >> 8) & 255, color & 255].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
const times = (m: Rgb[], [r, g, b]: Rgb) => m.map((row) => row[0] * r + row[1] * g + row[2] * b) as Rgb;
const lab = (rgb: Rgb): Rgb => {
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], rgb).map(Math.cbrt) as Rgb;
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms);
};
const seen = (color: number, sight: string) => lab(times(SIGHTS[sight], linear(color)).map((v) => Math.min(1, Math.max(0, v))) as Rgb);
const apart = (a: number, b: number, sight: string) => 100 * Math.hypot(...seen(a, sight).map((v, i) => v - seen(b, sight)[i]));
const closest = (colors: Record<Team, number>, sight: string) =>
  Math.min(...TEAMS.flatMap((a, i) => TEAMS.slice(i + 1).map((b) => apart(colors[a], colors[b], sight))));

/** How well text shows on a color (WCAG): 4.5 is enough for small text, 3 for large or bold. */
const light = (color: number) => { const [r, g, b] = linear(color); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: number, b: number) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test('color-blind mode: any two teams’ colors are far apart, with every kind of color blindness', () => {
  for (const sight of ['red-blind', 'green-blind', 'blue-blind']) assert.ok(closest(CLEAR_COLORS, sight) >= 15, `${sight}: ${closest(CLEAR_COLORS, sight)}`);
  assert.ok(closest(CLEAR_COLORS, 'usual') >= 20, `usual: ${closest(CLEAR_COLORS, 'usual')}`);
  // Which is what it is for: the usual red and green look much the same to many people.
  assert.ok(closest(TEAM_COLORS, 'green-blind') < 6);
});

test('the styles use the same colors, and what is written on them can be read', () => {
  const css = readFileSync(new URL('../client/src/styles.css', import.meta.url), 'utf8');
  /** The colors set in the first rule for a selector. */
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, selector);
    return Object.fromEntries([...css.slice(at, css.indexOf('}', at)).matchAll(/--([\w-]+):\s*(#[0-9a-f]+|var\(--\w+\))/g)].map((m) => [m[1], m[2]]));
  };
  const usual = css.slice(css.indexOf("/* Each team's color")).match(/:root \{[^}]*\}/)![0];
  const base = Object.fromEntries([...usual.matchAll(/--([\w-]+):\s*(#[0-9a-f]+|var\(--\w+\))/g)].map((m) => [m[1], m[2]]));
  const clear = { ...base, ...rule(':root.color-blind') };
  const value = (vars: Record<string, string>, name: string): number => {
    const v = vars[name];
    const other = v.match(/var\(--(\w+)\)/);
    if (other) return value(vars, other[1]);
    return parseInt(v.length === 4 ? [...v.slice(1)].map((c) => c + c).join('') : v.slice(1), 16);
  };
  for (const team of TEAMS) {
    assert.equal(value(base, team), TEAM_COLORS[team], `usual ${team}`);
    assert.equal(value(clear, team), CLEAR_COLORS[team], `color-blind ${team}`);
    assert.ok(contrast(value(clear, `on-${team}`), CLEAR_COLORS[team]) >= 4.5, `text on ${team}`);
    assert.ok(contrast(value(clear, `${team}-text`), 0xffffff) >= 4.5, `text in ${team} on white`);
  }
});

/** How much of a picture is colored in, from 0 to 1, at a place in it (0,0: the top left corner; 1,1: the bottom right one). */
const at = ({ width, height, data }: Picture, x: number, y: number) =>
  data[(Math.min(height - 1, Math.floor(y * height)) * width + Math.min(width - 1, Math.floor(x * width))) * 4 + 3] / 255;

test('the teams’ shapes on the map: a triangle, a square, a circle and a diamond, in the middle and in one color', () => {
  const seen = Object.fromEntries(TEAMS.map((t) => [t, teamShape(t, 128, 0.42 * 128, [255, 128, 0])])) as Record<Team, Picture>;
  for (const t of TEAMS) {
    const { width, height, data } = seen[t];
    assert.deepEqual([width, height, data.length], [128, 128, 128 * 128 * 4]);
    for (let i = 0; i < data.length; i += 4) assert.deepEqual([...data.slice(i, i + 3)], [255, 128, 0]);
    assert.equal(at(seen[t], 0.5, 0.5), 1, `${t}: the middle`);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0, 0.5]]) assert.equal(at(seen[t], x, y), 0, `${t}: nothing at the edges`);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) assert.equal(data[(y * 128 + x) * 4 + 3], data[(y * 128 + 127 - x) * 4 + 3], `${t}: the same on both sides`);
  }
  // A place in its corners tells each from the others: only the square has its top ones, only the triangle reaches the bottom ones.
  const corners = (t: Team) => [at(seen[t], 0.34, 0.34), at(seen[t], 0.3, 0.675), at(seen[t], 0.355, 0.355), at(seen[t], 0.5, 0.26)].map(Math.round);
  assert.deepEqual(corners('blue'), [1, 0, 1, 0]);
  assert.deepEqual(corners('red'), [0, 1, 0, 0]);
  assert.deepEqual(corners('green'), [0, 0, 1, 0]);
  assert.deepEqual(corners('yellow'), [0, 0, 0, 1]);
  assert.equal(Math.round(at(teamShape('green', 128, 54, [0, 0, 0], 0.5), 0.5, 0.5) * 10), 5, 'see-through, if asked');
});

test('the beam that shows which way you face points up, and fades out', () => {
  const beam = headingBeam();
  assert.ok(at(beam, 0.5, 0.4) > 0.5 && at(beam, 0.5, 0.25) > 0.25 && at(beam, 0.5, 0.25) < 0.4 && at(beam, 0.5, 0.05) < 0.05);
  for (const [x, y] of [[0.5, 0.7], [0.25, 0.5], [0.75, 0.5], [0.1, 0.1], [0.5, 0]]) assert.equal(at(beam, x, y), 0);
});
