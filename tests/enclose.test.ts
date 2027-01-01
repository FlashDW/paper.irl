import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holesAlong, holesAt, inSpans, spanIndex } from '../server/enclose.js';
import type { Span } from '../shared/grid.js';

/** A map of one team's pixels, drawn as text: '#' is the team's, anything else is open ground. */
function grid(rows: string[], at = { x: 100, y: 100 }) {
  const cells = new Set<string>();
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && cells.add(`${at.x + x},${at.y + y}`)));
  return {
    cells,
    isTeam: (x: number, y: number) => cells.has(`${x},${y}`),
    /** Makes (x, y) (relative to the drawing) the team's, and returns what that cuts off. */
    add(x: number, y: number) {
      cells.add(`${at.x + x},${at.y + y}`);
      return holesAt(at.x + x, at.y + y, this.isTeam).map((h) => ({
        size: h.size,
        cells: h.spans.flatMap(([y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, k) => `${x0 + k - at.x},${y - at.y}`)),
      }));
    },
  };
}

test('closing a ring fills what it surrounds, side to side or corner to corner', () => {
  const side = grid([
    '#####',
    '#...#',
    '#...#',
    '#...#',
    '###.#',
  ]);
  const holes = side.add(3, 4);
  assert.equal(holes.length, 1);
  assert.equal(holes[0].size, 9);
  assert.deepEqual(holes[0].cells.sort(), ['1,1', '1,2', '1,3', '2,1', '2,2', '2,3', '3,1', '3,2', '3,3']);

  // The last pixel only touches the ring corner to corner, on both sides: that closes it too.
  const diagonal = grid([
    '###..',
    '#....',
    '#...#',
    '#####',
  ]);
  const d = diagonal.add(3, 1);
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].cells.sort(), ['1,1', '1,2', '2,1', '2,2', '3,2']);
});

test('nothing is filled when nothing is cut off', () => {
  // A curve touched at its end, a line out and back, two separate pieces joined.
  const curve = grid([
    '#####',
    '#....',
    '#....',
    '#####',
  ]);
  assert.deepEqual(curve.add(5, 0), []);
  const line = grid(['###...']);
  assert.deepEqual(line.add(3, 0), []);
  const two = grid([
    '##.##',
    '.....',
  ]);
  assert.deepEqual(two.add(2, 0), [], 'joining two pieces surrounds nothing');
  const pocketless = grid([
    '#.#',
    '#.#',
    '#.#',
  ]);
  assert.deepEqual(pocketless.add(1, 1), [], 'a bridge between two walls: both sides stay open');
});

test('rings around other things: islands inside are kept, ground cut in two both fills', () => {
  const island = grid([
    '#######',
    '#.....#',
    '#..#..#',
    '#.....#',
    '###.###',
  ]);
  const holes = island.add(3, 4);
  assert.equal(holes.length, 1);
  assert.equal(holes[0].size, 15, 'the island is inside the runs (the team\'s already)');
  assert.ok(!holes[0].cells.includes('3,4'));

  // Ground already surrounded (an old ring), crossed from wall to wall: both halves fill.
  const old = grid([
    '#######',
    '#..#..#',
    '#..#..#',
    '#.....#',
    '#######',
  ]);
  const halves = old.add(3, 3);
  assert.equal(halves.length, 2);
  assert.deepEqual(halves.map((h) => h.size).sort(), [6, 6]);
});

test('a huge ring closes and fills, its edge followed rather than its inside', () => {
  const S = 3000;
  const cells = new Set<number>();
  const key = (x: number, y: number) => y * 10_000 + x;
  for (let i = 0; i < S; i++) {
    cells.add(key(i, 0));
    cells.add(key(i, S - 1));
    cells.add(key(0, i));
    cells.add(key(S - 1, i));
  }
  cells.delete(key(S - 1, S / 2));
  const isTeam = (x: number, y: number) => x >= 0 && y >= 0 && cells.has(key(x, y));
  const t0 = performance.now();
  assert.deepEqual(holesAt(S - 1, S / 2 - 1, isTeam), [], 'still open');
  cells.add(key(S - 1, S / 2));
  const holes = holesAt(S - 1, S / 2, isTeam);
  const ms = performance.now() - t0;
  assert.equal(holes.length, 1);
  assert.equal(holes[0].size, (S - 2) ** 2);
  assert.equal(holes[0].spans.length, S - 2);
  assert.ok(ms < 2000, `${ms} ms`);
});

test('many pixels becoming a team’s at once: everything they surround is found, and nothing else', () => {
  // Checked against flooding the open ground from the outside, on random maps.
  let seed = 7;
  const random = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
  const W = 26, OFF = 50;
  let found = 0;
  for (let round = 0; round < 1500; round++) {
    const density = 0.15 + random() * 0.5;
    const land = Array.from({ length: W * W }, () => random() < density);
    const isTeam = (x: number, y: number) => x >= OFF && y >= OFF && x < OFF + W && y < OFF + W && land[(y - OFF) * W + x - OFF];
    const cells = land.flatMap((l, i) => (l ? [{ x: OFF + (i % W), y: OFF + Math.floor(i / W) }] : []));
    // The ground that can be reached from outside, side by side.
    const open = new Set<number>();
    const todo = [[OFF - 1, OFF - 1]];
    while (todo.length) {
      const [x, y] = todo.pop()!;
      const key = y * 1000 + x;
      if (x < OFF - 1 || y < OFF - 1 || x > OFF + W || y > OFF + W || open.has(key) || isTeam(x, y)) continue;
      open.add(key);
      todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const surrounded = new Set<number>();
    for (let y = OFF; y < OFF + W; y++) for (let x = OFF; x < OFF + W; x++) if (!isTeam(x, y) && !open.has(y * 1000 + x)) surrounded.add(y * 1000 + x);
    const holes = holesAlong(cells, isTeam);
    const ground = holes.flatMap(({ spans, size, at }) => {
      const inside = spans.flatMap(([y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y]));
      assert.equal(inside.length, size);
      assert.ok(isTeam(at.x, at.y));
      return inside.filter(([x, y]) => !isTeam(x, y)).map(([x, y]) => y * 1000 + x);
    });
    assert.deepEqual([...new Set(ground)].sort(), [...surrounded].sort(), `round ${round}`);
    found += holes.length;
  }
  assert.ok(found > 5000, `${found} areas`);

  // Beside only some of the land: the ground next to those cells, wherever its edge goes.
  const two = grid([
    '#####.#####',
    '#...#.#...#',
    '#...#.#...#',
    '#####.#####',
  ]);
  const one = holesAlong([{ x: 102, y: 100 }, { x: 103, y: 100 }], two.isTeam);
  assert.deepEqual(one.map((h) => [h.size, h.at]), [[6, { x: 102, y: 100 }]], 'the ring they are on, once');
  // With up to 20 steps an edge: enough for the ring's inside (10), also beside the outside's (22); not with 5.
  assert.deepEqual(holesAlong([{ x: 102, y: 100 }], two.isTeam, 20).map((h) => h.size), [6]);
  assert.deepEqual(holesAlong([{ x: 102, y: 100 }], two.isTeam, 5), []);
});

test('span look-ups', () => {
  const spans: Span[] = [[5, 10, 12], [5, 1, 3], [6, 0, 0]];
  const rows = spanIndex(spans);
  assert.equal(inSpans(rows, 2, 5), true);
  assert.equal(inSpans(rows, 4, 5), false);
  assert.equal(inSpans(rows, 12, 5), true);
  assert.equal(inSpans(rows, 13, 5), false);
  assert.equal(inSpans(rows, 0, 6), true);
  assert.equal(inSpans(rows, 0, 7), false);
});
