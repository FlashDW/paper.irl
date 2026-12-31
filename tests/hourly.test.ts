import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/db.js';
import { TimeLapses } from '../server/lapse.js';
import type { Cell } from '../shared/grid.js';
import { TEAM_COLORS, type EditTuple, type Team } from '../shared/protocol.js';
import { LAPSE_HOUR_MS as HOUR, planReplay } from '../shared/replay.js';

/**
 * The time-lapse tells what was drawn to the hour, so that nobody can be followed with it: not when they
 * passed a place, and not which way they went.
 */
const L = 21;
const START = Date.UTC(2026, 11, 30, 15);
const o = { x: 1_000_000, y: 700_000 };
const c = (dx: number, dy: number): Cell => ({ x: o.x + dx, y: o.y + dy });
const row = (dx: number, dy: number, n: number) => Array.from({ length: n }, (_, i) => c(dx + i, dy));
/** Round a w × h inside whose top left is (dx, dy). */
const ring = (dx: number, dy: number, w: number, h: number): Cell[] => [
  ...row(dx - 1, dy - 1, w + 1),
  ...Array.from({ length: h + 1 }, (_, i) => c(dx + w, dy - 1 + i)),
  ...row(dx, dy + h, w + 1).reverse(),
  ...Array.from({ length: h + 1 }, (_, i) => c(dx - 1, dy + h - i)),
];

const dir = mkdtempSync(join(tmpdir(), 'paperirl-hourly-'));
const open: Store[] = [];
/** A game of its own, with a player on each team, and the clock in the test's hands. */
function game(name: string) {
  const store = new Store(join(dir, `${name}.db`), L);
  open.push(store);
  const ids = {} as Record<Team, number>;
  for (const team of ['red', 'blue', 'green'] as const) {
    const p = store.createPlayer(`${team}1`, 'x');
    store.setTeam(p.id, team);
    ids[team] = p.id;
  }
  const at = (t: number) => mock.timers.setTime(t);
  return {
    store,
    /** Pixels one after another from time `t`, `every` ms apart. */
    walk(team: Team, cells: Cell[], t: number, every = 2000) {
      cells.forEach((p, i) => {
        at(t + i * every);
        store.paintCells([p], team, ids[team]);
      });
    },
    /** A loop filled in at time `t`: its w × h inside. */
    fill(team: Team, dx: number, dy: number, w: number, h: number, t: number) {
      at(t);
      const cells = Array.from({ length: h }, (_, i) => row(dx, dy + i, w)).flat();
      store.paintCells(cells, team, ids[team], { history: false });
      store.recordFill(ids[team], team, Array.from({ length: h }, (_, i) => [o.y + dy + i, o.x + dx, o.x + dx + w - 1]), t);
    },
    lapses: (most = 50_000) => new TimeLapses(store, most),
  };
}
const area = (side: number, from = -8) => ({ x0: o.x + from, y0: o.y + from, x1: o.x + from + side - 1, y1: o.y + from + side - 1 });
mock.timers.enable({ apis: ['Date'], now: START });
afterEach(() => open.splice(0).forEach((s) => s.close()));

/** What everyone gets: pixel by pixel in 1.6, before 1.6, and zoomed out. */
async function everything(g: ReturnType<typeof game>) {
  const l = g.lapses();
  return [l.pixels(area(64)), l.latest(area(64)), await l.of({ ...area(64), step: 2 }), await l.of({ ...area(64), step: 8 })];
}

test('the time-lapse is the same whichever way and whenever within the hour it was drawn', async () => {
  const loop = ring(1, 1, 6, 4), line = row(10, 20, 30);
  const one = game('one'), other = game('other');
  one.walk('red', loop, START + 5 * 60_000);
  one.fill('red', 1, 1, 6, 4, START + 7 * 60_000);
  one.walk('red', line, START + 20 * 60_000);
  one.walk('blue', row(10, 24, 30), START + 40 * 60_000);
  // The other way round, in another order, at another pace, and closed somewhere else.
  other.walk('blue', row(10, 24, 30).reverse(), START + 1000, 700);
  other.walk('red', line.slice().reverse(), START + 3 * 60_000, 9000);
  other.walk('red', [...loop.slice(9), ...loop.slice(0, 9)].reverse(), START + 30 * 60_000, 500);
  other.fill('red', 1, 1, 6, 4, START + HOUR - 1000);
  const [a, b] = [await everything(one), await everything(other)];
  assert.ok((a[0] as EditTuple[]).length === loop.length + 24 + 60);
  assert.deepEqual(a, b);
});

test('times are the hour and a made-up few seconds, and give away nothing of the way that was gone', () => {
  const g = game('times');
  g.walk('red', row(0, 0, 200), START + 13 * 60_000 + 7000, 3000);
  const edits = g.lapses().pixels(area(256))!;
  assert.equal(edits.length, 200);
  assert.ok(edits.every((e) => e[3] >= START && e[3] < START + 60_000), 'in the first minute of the hour');
  // Someone going along would have about every pixel right after the one beside it.
  const steps = edits.slice(1).filter((e, i) => Math.abs(e[0] - edits[i][0]) === 1).length;
  assert.ok(steps < 20, `${steps} of 199 come after one beside them`);
  const later = edits.slice(1).filter((e, i) => e[0] > edits[i][0]).length;
  assert.ok(later > 60 && later < 140, `${later} of 199 go the way that was gone`);
  assert.equal(planReplay(edits).fills.length, 0);
});

test('hour by hour: each hour has what it left on the map, once', async () => {
  const g = game('hours');
  g.walk('red', row(0, 0, 4), START + 1000);
  g.walk('blue', row(0, 0, 2), START + 10 * 60_000);
  g.walk('red', row(1, 0, 1), START + 20 * 60_000);
  g.walk('green', row(0, 0, 3), START + 2 * HOUR + 5000);
  // Taken over and back within an hour: nobody's to know.
  g.walk('blue', row(3, 0, 1), START + 3 * HOUR + 1000);
  g.walk('red', row(3, 0, 1), START + 3 * HOUR + 9000);
  const told = (edits: EditTuple[]) => edits.map((e) => [e[0] - o.x, e[2], Math.floor((e[3] - START) / HOUR)].join(' ')).sort();
  const { red, blue, green } = TEAM_COLORS;
  const want = [`0 ${blue} 0`, `1 ${red} 0`, `2 ${red} 0`, `3 ${red} 0`, `0 ${green} 2`, `1 ${green} 2`, `2 ${green} 2`].sort();
  assert.deepEqual(told(g.lapses().pixels(area(64))!), want);
  const { edits } = await g.lapses().of({ ...area(64), step: 8 });
  assert.deepEqual(edits.map((e) => [e[2], Math.floor((e[3] - START) / HOUR)]), [[red, 0], [green, 2], [red, 3]], 'a square: its newest pixel, by the hour');
});

test('an hour\'s loops each flood in from their middle, after its trails; a trail inside doesn\'t part them', () => {
  const g = game('loops');
  g.walk('red', row(3, 4, 4), START + 1000); // Inside the loop to come.
  g.walk('red', ring(1, 1, 9, 7), START + 60_000);
  g.fill('red', 1, 1, 9, 3, START + 5 * 60_000);
  for (const [x, w] of [[1, 2], [7, 3]]) g.fill('red', x, 4, w, 1, START + 5 * 60_000);
  g.fill('red', 1, 5, 9, 3, START + 5 * 60_000);
  g.fill('red', 30, 30, 5, 5, START + 50 * 60_000);
  g.fill('blue', 30, 36, 5, 5, START + 55 * 60_000);
  const edits = g.lapses().pixels(area(64))!;
  const plan = planReplay(edits);
  assert.equal(plan.fills.length, 3);
  assert.ok(plan.fills[0].start >= plan.edits.filter((e) => !e[4]).length, 'after the trails');
  const middles = plan.fills.map((f) => [f.origin[0] - o.x, f.origin[1] - o.y, f.color].join(' ')).sort();
  assert.deepEqual(middles, [`32.5 32.5 ${TEAM_COLORS.red}`, `32.5 38.5 ${TEAM_COLORS.blue}`, `5.5 4.5 ${TEAM_COLORS.red}`]);
});

test('too much for a version before 1.6: whole hours of the newest, or the middle of the map it shows', () => {
  const g = game('many');
  g.walk('red', row(0, 0, 30), START + 1000);
  g.walk('blue', row(0, 5, 30), START + HOUR + 1000);
  g.walk('green', row(0, 10, 30), START + 2 * HOUR + 1000);
  const hours = (edits: EditTuple[]) => [...new Set(edits.map((e) => Math.floor((e[3] - START) / HOUR)))];
  const some = g.lapses(80).latest(area(64));
  assert.deepEqual([some.truncated, some.edits.length, hours(some.edits)], [true, 60, [1, 2]], 'none of the hour there is no room for all of');
  assert.equal(g.lapses(80).pixels(area(64)), null);
  assert.deepEqual([g.lapses(91).latest(area(64)).truncated, g.lapses(91).pixels(area(64))!.length], [false, 90]);
  // More in the last hour than there's room for.
  const few = g.lapses(25).latest(area(64, -17));
  assert.equal(few.truncated, true);
  assert.ok(few.edits.length > 0 && few.edits.length < 25, `${few.edits.length}`);
  const xs = few.edits.map((e) => e[0] - o.x);
  assert.ok(Math.min(...xs) >= -1 && Math.max(...xs) <= 30, 'from the middle');
  for (const y of new Set(few.edits.map((e) => e[1]))) {
    const line = few.edits.filter((e) => e[1] === y).map((e) => e[0]).sort((a, b) => a - b);
    assert.equal(line.at(-1)! - line[0] + 1, line.length, 'all there is there');
  }
  assert.equal(g.lapses(1).latest({ x0: o.x, y0: o.y, x1: o.x, y1: o.y }).edits.length, 1);
});

test('the newest changes are found by when they were made, also in a trail that began long before', () => {
  const g = game('newest');
  // One trail over eight minutes in one part, and meanwhile a lot in another.
  const line = row(0, 0, 9);
  g.walk('red', line.slice(0, 1), START);
  for (let i = 1; i < 9; i++) {
    g.walk('blue', row(0, 300 + i, 20), START + i * 55_000, 10);
    g.walk('red', [line[i]], START + i * 60_000);
  }
  const all = g.store.edits(o.x - 8, o.y - 8, o.x + 600, o.y + 600, 1000);
  assert.equal(all.length, 9 + 8 * 20);
  assert.deepEqual(g.store.edits(o.x - 8, o.y - 8, o.x + 600, o.y + 600, 30), all.slice(-30));
});
