import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILL_SETTLE_MS, cellsToSpans, planReplay } from '../shared/replay.js';
import type { EditTuple } from '../shared/protocol.js';

const RED = 0xe53935, BLUE = 0x1e6fe5;

test('trail pixels play one after another, 0.15 s each, 3 to 8 s in all', () => {
  const trail: EditTuple[] = Array.from({ length: 10 }, (_, i) => [i, 0, RED, 1000 + i * 100]);
  const plan = planReplay(trail);
  assert.equal(plan.total, 3000);
  assert.equal(plan.fills.length, 0);
  assert.equal(plan.countAt(0), 0);
  assert.equal(plan.countAt(299), 0);
  assert.equal(plan.countAt(300), 1);
  assert.equal(plan.countAt(1500), 5);
  assert.equal(plan.countAt(plan.total), 10);
  const long = planReplay(Array.from({ length: 1000 }, (_, i): EditTuple => [i, 0, RED, i]));
  assert.equal(long.total, 8000);
});

test('a filled-in loop is one event: it floods in from the pixel that closed it, then all its pixels are on', () => {
  // A ring round a 3 × 2 inside, closed at (0, 1); the inside is saved as a fill at the same moment.
  const ring: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
  const edits: EditTuple[] = ring.map(([x, y], i) => [x, y, RED, 1000 + i * 1000]);
  const t = edits[edits.length - 1][3];
  const inside: EditTuple[] = [[3, 2, RED, t, 1], [1, 1, RED, t, 1], [2, 1, RED, t, 1], [3, 1, RED, t, 1], [1, 2, RED, t, 1], [2, 2, RED, t, 1]];
  // (Even listed before the pixel that closed it, the fill comes after it.)
  const plan = planReplay([...edits.slice(0, -1), ...inside, edits[edits.length - 1]]);
  assert.equal(plan.edits.length, 20);
  assert.deepEqual(plan.edits[13].slice(0, 2), [0, 1]);
  assert.equal(plan.fills.length, 1);
  const [fill] = plan.fills;
  assert.equal(fill.start, 14);
  assert.equal(fill.end, 20);
  assert.equal(fill.color, RED);
  assert.deepEqual(fill.origin, [0.5, 1.5]);
  assert.deepEqual(fill.spans, [[1, 1, 3], [2, 1, 3]]);
  assert.ok(fill.ms >= 150 && fill.ms <= 1000, `${fill.ms}`);
  assert.equal(fill.at, 3000, 'the trail takes 3 s');
  assert.equal(plan.total, 3000 + fill.ms + FILL_SETTLE_MS, 'then the fill, and a moment for it to settle');
  // Nothing of it shows until it has flooded in; then all of it at once.
  assert.equal(plan.countAt(fill.at - 1), 13);
  assert.equal(plan.countAt(fill.at), 14);
  assert.equal(plan.countAt(fill.at + fill.ms / 2), 14);
  assert.equal(plan.fillAt(fill.at + fill.ms / 2), fill);
  assert.equal(plan.countAt(fill.at + fill.ms), 20);
  assert.equal(plan.fillAt(fill.at + fill.ms), null);
  assert.equal(plan.fillAt(fill.at - 1), null);
});

test('only a marked fill plays as one: a walk drawn all at one moment stays a trail, squares in it or not', () => {
  // (Sent late, with no signal, or the corner of a walk that doubles back.)
  const area: EditTuple[] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) area.push([x, y, RED, 5000]);
  const plan = planReplay(area);
  assert.equal(plan.fills.length, 0);
  assert.equal(plan.countAt(plan.total / 2), 8, 'pixel by pixel');
});

test('cells become rows, merged where they touch', () => {
  assert.deepEqual(cellsToSpans([[5, 2], [3, 1], [4, 1], [7, 1], [6, 2]]), [[1, 3, 4], [1, 7, 7], [2, 5, 6]]);
});
