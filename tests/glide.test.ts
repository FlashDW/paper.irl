import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Glide, ROUND, entries, growing, outerCorners, outline } from '../client/src/glide.js';
import { lineCells } from '../shared/grid.js';

test('between two locations the dot goes on at an even pace, from wherever it is, and never stops on the way', () => {
  const g = new Glide();
  assert.equal(g.at(0), null);
  g.go({ x: 0, y: 0 }, 0);
  assert.deepEqual(g.at(0), { x: 0, y: 0 }, 'the first place: there at once');
  assert.equal(g.left(0), 0);
  // A location a second, one pixel on each time.
  let last = 0, still = 0;
  for (let now = 0, n = 0; now <= 10_000; now += 20) {
    if (now % 1000 === 0 && now) g.go({ x: ++n, y: 0 }, now);
    const { x } = g.at(now)!;
    assert.ok(x >= last && x - last < 0.03, `${last} to ${x} at ${now} ms`);
    if (now > 1000 && x === last) still++;
    last = x;
  }
  assert.ok(still <= 1, `it stood still ${still} times`);
  // Then it gets there, and stays.
  assert.deepEqual(g.at(13_000), { x: 10, y: 0 });
  assert.equal(g.left(13_000), 0);
  g.jump({ x: 50, y: 50 });
  assert.deepEqual(g.at(13_000), { x: 50, y: 50 });
  // However rarely they come, it doesn't take longer than a moment.
  for (let k = 1; k < 9; k++) g.go({ x: 50 + k, y: 50 }, 13_000 + k * 3500);
  assert.ok(g.left(13_000 + 8 * 3500) <= 1500);
});

test('pixels on the way show when the dot gets to them, in order; those it has passed, at once', () => {
  const a = { x: 0.5, y: 0.5 }, b = { x: 3.5, y: 0.5 };
  const cells = lineCells({ x: 0, y: 0 }, { x: 3, y: 0 });
  const at = entries(a, b, cells);
  assert.equal(at[0], 0);
  [1 / 6, 3 / 6, 5 / 6].forEach((p, i) => assert.ok(Math.abs(at[i + 1] - p) < 0.02, `${at[i + 1]}`));
  // On a slant the line has pixels the straight way only touches: with the next one.
  const slant = lineCells({ x: 0, y: 0 }, { x: 2, y: 2 });
  const s = entries({ x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 }, slant);
  assert.equal(s.length, slant.length);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] >= s[i - 1]);

  const g = new Glide();
  g.jump(a);
  g.go(b, 1000);
  const due = g.reaches(a, cells, 1000);
  assert.equal(due[0], 0);
  for (let i = 1; i < cells.length; i++) {
    assert.ok(due[i] > due[i - 1] && due[i] <= g.left(1000));
    assert.equal(Math.floor(g.at(1000 + due[i] + 25)!.x), cells[i].x, 'the dot is on it by then');
  }
  // It had gone ahead (small moves that didn't count): only what's left of the way is waited for.
  const ahead = new Glide();
  ahead.jump({ x: 2.6, y: 0.5 });
  ahead.go(b, 1000);
  const rest = ahead.reaches(a, cells, 1000);
  assert.deepEqual(rest.slice(0, 3), [0, 0, 0]);
  assert.ok(rest[3] > 0 && rest[3] < ahead.left(1000));
});

test('only outer corners of what is drawn are round, whoever holds the pixels next to them', () => {
  // . . . .
  // . 1 1 .
  // . 1 . 2
  const map = ['....', '.11.', '.1.2'];
  const at = (x: number, y: number) => Number(map[y]?.[x]?.replace('.', '0') ?? 0);
  assert.deepEqual(outerCorners(1, 1, 2, 1, at), [true, true, false, false], 'not where a pixel touches it corner to corner');
  assert.deepEqual(outerCorners(1, 2, 1, 1, at), [false, false, true, true]);
  assert.deepEqual(outerCorners(3, 2, 1, 1, at), [false, true, true, true]);
});

test('a pixel’s outline stays on the pixel, round corners and all, and a growing one ends as it', () => {
  const square = outline(5, 7, 1, 1, [false, false, false, false]);
  assert.deepEqual(square, [[5, 7], [6, 7], [6, 8], [5, 8], [5, 7]]);
  const round = outline(5, 7, 1, 1, [true, true, true, true]);
  assert.deepEqual(round[0], round.at(-1));
  for (const [x, y] of round) assert.ok(x >= 5 - 1e-9 && x <= 6 + 1e-9 && y >= 7 - 1e-9 && y <= 8 + 1e-9);
  const area = (r: [number, number][]) => Math.abs(r.slice(1).reduce((n, [x, y], i) => n + r[i][0] * y - x * r[i][1], 0)) / 2;
  assert.ok(area(round) > 0.9 && area(round) < 1, `${area(round)}`);

  const all: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const xs = (p: number) => growing({ x: 5, y: 7 }, dx, dy, p, all).map(([x, y]) => (dx ? x : y));
    const [from, to] = dx + dy > 0 ? [Math.min, Math.max] : [Math.max, Math.min];
    const enter = (dx ? 5 : 7) + (dx + dy > 0 ? 0 : 1);
    // From the side it was entered by (and a little over the pixel before, whose corners were round)...
    assert.ok(Math.abs(from(...xs(0.2)) - (enter - (dx + dy) * ROUND)) < 1e-9);
    assert.ok(Math.abs(to(...xs(0.2)) - (enter + (dx + dy) * 0.2)) < 1e-9);
    // ...to the other.
    assert.ok(Math.abs(to(...xs(1)) - (enter + dx + dy)) < 1e-9);
  }
  assert.deepEqual(growing({ x: 5, y: 7 }, 0, 0, 1, all), outline(5, 7, 1, 1, all), 'the first one, from its middle');
});
