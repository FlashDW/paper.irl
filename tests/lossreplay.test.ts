import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lossPlace, lossPlan } from '../client/src/lossReplay.js';
import type { LostPiece } from '../shared/alerts.js';
import { TEAM_COLORS, type EditTuple, type Team } from '../shared/protocol.js';

const trail = (team: Team, ...cells: [number, number][]): LostPiece => ({ team, loop: false, runs: cells.flatMap(([x, y]) => [y, x, x]) });
const loop = (team: Team, x0: number, y0: number, x1: number, y1: number): LostPiece => ({ team, loop: true, runs: Array.from({ length: y1 - y0 + 1 }, (_, i) => [y0 + i, x0, x1]).flat() });
const ALL = { x0: 0, y0: 0, x1: 10_000, y1: 10_000 };

test('the map shows where it happened: what was taken near the biggest piece, and near that', () => {
  const pieces = [trail('red', [100, 100], [101, 100]), trail('red', [150, 100]), trail('blue', [5000, 5000]), loop('red', 200, 90, 260, 140), trail('red', [320, 100])];
  const place = lossPlace(pieces, { x: 230, y: 115 })!;
  assert.deepEqual(place.box, { x0: 99, y0: 89, x1: 321, y1: 141 });
  assert.deepEqual(place.pieces, pieces.filter((p) => p.team === 'red'), 'in their order');
  assert.deepEqual(lossPlace(pieces, { x: 5000, y: 5000 })!.pieces, [pieces[2]]);
  // A big place reaches farther.
  const far = [loop('red', 0, 0, 1000, 10), trail('red', [1900, 5])];
  assert.equal(lossPlace(far, { x: 500, y: 5 })!.pieces.length, 2);
  assert.equal(lossPlace([], { x: 1, y: 1 }), null);
});

test('it plays in the order the pixels were taken, from the map with them still yours', () => {
  const now: EditTuple[] = [[10, 10, TEAM_COLORS.red, 5], [11, 10, TEAM_COLORS.red, 5], [40, 40, TEAM_COLORS.blue, 5]];
  const pieces = [trail('red', [12, 10], [11, 10], [10, 10]), loop('red', 10, 11, 12, 13), trail('blue', [40, 40], [12, 10])];
  const { plan, before } = lossPlan(pieces, ALL, 1, 'green', now);
  assert.deepEqual(plan.edits.map((e) => e.slice(0, 2)).slice(0, 3), [[12, 10], [11, 10], [10, 10]], 'right to left, as they went');
  assert.deepEqual(plan.edits.at(-1)!.slice(0, 3), [40, 40, TEAM_COLORS.blue]);
  assert.equal(plan.edits.length, 13, 'one taken twice changes once');
  assert.equal(plan.fills.length, 1);
  assert.deepEqual([plan.fills[0].start, plan.fills[0].end], [3, 12], 'the loop floods in as one, after the way there');
  // What it starts from: everybody's pixels, and the lost ones in green.
  const shown = new Map(before.map(([x, y, color]) => [`${x}:${y}`, color]));
  assert.equal(shown.size, 13);
  assert.ok([...shown.values()].every((c) => c === TEAM_COLORS.green));
  assert.deepEqual(before.slice(0, 3), now);
});

test('zoomed out it plays in bigger squares, and only what is in view', () => {
  const pieces = [trail('red', [8, 8], [9, 8], [10, 8], [11, 8], [12, 8]), loop('red', 0, 100, 63, 163), trail('red', [900, 900])];
  const { plan, before } = lossPlan(pieces, { x0: 0, y0: 0, x1: 255, y1: 255 }, 4, 'green', []);
  assert.deepEqual(plan.edits.slice(0, 2).map((e) => e.slice(0, 2)), [[2, 2], [3, 2]]);
  assert.equal(plan.edits.length, 2 + 16 * 16);
  assert.equal(before.length, plan.edits.length);
});
