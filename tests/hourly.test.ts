import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/db.js';
import { TimeLapses, toHours } from '../server/lapse.js';
import type { Cell } from '../shared/grid.js';
import { TEAM_COLORS, type EditTuple, type Team } from '../shared/protocol.js';
import { LAPSE_HOUR_MS as HOUR, planReplay, sameMoment } from '../shared/replay.js';

/**
 * The time-lapse shows what was drawn in the order it was, but tells the time only to the hour, so nobody
 * can see from it when a player was where.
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
  };
}
const area = { x0: o.x - 8, y0: o.y - 8, x1: o.x + 55, y1: o.y + 55 };
mock.timers.enable({ apis: ['Date'], now: START });
afterEach(() => open.splice(0).forEach((s) => s.close()));

/** What everyone gets: pixel by pixel, and zoomed out. */
const everything = async (store: Store) => [
  toHours(store.edits(area.x0, area.y0, area.x1, area.y1, 50_000)),
  await new TimeLapses(store, 50_000).of({ ...area, step: 2 }),
  await new TimeLapses(store, 50_000).of({ ...area, step: 8 }),
];

test('the time-lapse is the same whenever within the hour it was drawn, and how fast', async () => {
  const loop = ring(1, 1, 6, 4), line = row(10, 20, 30);
  const one = game('one'), other = game('other');
  one.walk('red', loop, START + 5 * 60_000);
  one.fill('red', 1, 1, 6, 4, START + 7 * 60_000);
  one.walk('blue', line, START + 20 * 60_000);
  one.walk('red', line.slice(5, 9), START + 40 * 60_000);
  other.walk('red', loop, START + 1000, 500);
  other.fill('red', 1, 1, 6, 4, START + 30 * 60_000);
  other.walk('blue', line, START + 31 * 60_000, 9000);
  other.walk('red', line.slice(5, 9), START + HOUR - 5000, 300);
  const [a, b] = [await everything(one.store), await everything(other.store)];
  assert.equal((a[0] as EditTuple[]).length, loop.length + 24 + 30 + 4);
  assert.deepEqual(a, b);
});

test('each pixel comes in the order it was drawn, with the hour and a count; a loop floods in from where it closed', () => {
  const g = game('order');
  const loop = ring(1, 1, 6, 4), line = row(10, 20, 30).reverse();
  g.walk('red', loop, START + 13 * 60_000);
  g.fill('red', 1, 1, 6, 4, START + 14 * 60_000);
  g.fill('red', 1, 30, 6, 4, START + 14 * 60_000 + 100);
  g.walk('red', line, START + 2 * HOUR + 50 * 60_000);
  const edits = toHours(g.store.edits(area.x0, area.y0, area.x1, area.y1, 50_000));
  const trail = edits.filter((e) => !e[4]);
  assert.deepEqual(trail.map(([x, y]) => ({ x, y })), [...loop, ...line]);
  assert.deepEqual(trail.map((e) => e[3]), [...loop.map((_, i) => START + i), ...line.map((_, i) => START + 2 * HOUR + i)]);
  assert.deepEqual([...new Set(edits.filter((e) => e[4]).map((e) => e[3]))], [START + loop.length, START + loop.length + 1]);
  const { fills } = planReplay(edits);
  const last = loop.at(-1)!;
  assert.deepEqual(fills.map((f) => f.origin), [[last.x + 0.5, last.y + 0.5], [o.x + 4, o.y + 32]], 'the second one closed out of sight');
});

test('with the map moved or zoomed, the time-lapse goes on from the same pixel', async () => {
  const g = game('moved');
  g.walk('red', row(0, 0, 40), START);
  g.walk('blue', row(0, 5, 40), START + HOUR);
  const lapses = new TimeLapses(g.store, 50_000);
  const at = (x0: number, x1: number) => ({ plan: planReplay(toHours(g.store.edits(o.x + x0, o.y - 8, o.x + x1, o.y + 8, 50_000))), step: 1 });
  const from = at(0, 30), moved = at(10, 50);
  const last = (l: { plan: ReturnType<typeof planReplay> }, pos: number) => l.plan.edits[l.plan.countAt(pos + 1e-6) - 1];
  for (const shown of [15, 25, 31 + 12, 31 + 20]) {
    const was = from.plan.edits[shown - 1];
    assert.deepEqual(last(moved, sameMoment(moved, from, shown)).slice(0, 3), was.slice(0, 3));
  }
  assert.equal(sameMoment(moved, from, 0), 0);
  assert.equal(sameMoment(moved, from, 5), 0, 'none of it is here yet');
  assert.equal(last(moved, sameMoment(moved, from, 31 + 5))[2], TEAM_COLORS.red, 'all of the hour before is');
  const { edits, step } = await lapses.of({ ...area, step: 8 });
  const far = { plan: planReplay(edits), step };
  const square = last(far, sameMoment(far, from, 20));
  assert.deepEqual([square[0], square[2]], [(o.x + 19) >> 3, TEAM_COLORS.red]);
});
