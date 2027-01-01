import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { MOST_SCENES, lookedLike, loopBox, planScenes, takeOut } from '../client/src/loops.js';
import { gridToLngLat, lineCells, lngLatToCell, type Cell } from '../shared/grid.js';
import { TEAM_CODE, TEAM_COLORS, TRIP_UPLOAD_PATH, type EditTuple, type FillEvent, type History, type Team } from '../shared/protocol.js';
import { LAPSE_HOUR_MS } from '../shared/replay.js';

/**
 * Loops shown whole as they fill in, also those the app missed; and the time-lapse of any part of the map,
 * zoomed out as far as it goes.
 */
const L = 21;
const field = lngLatToCell(2.3445, 48.8884, L); // Paris
const at = (dx: number, dy: number): Cell => ({ x: field.x + dx, y: field.y + dy });

let app: ReturnType<typeof createApp>;
let url = '';
const sockets: Socket[] = [];
const dbPath = join(mkdtempSync(join(tmpdir(), 'paperirl-loops-')), 'test.db');
async function start() {
  app = createApp({
    port: 0,
    dbPath,
    gridLevel: L,
    maxAccuracyMeters: 150,
    relaxedAccuracyMeters: 5000,
    maxSpeedMps: 1e9,
    devLocationAllowed: false,
    nearbyRadius: 1024,
    hoodProvider: null,
    boardCacheMs: 0,
  });
  url = `http://localhost:${await app.listen()}`;
}
before(start);
after(async () => {
  sockets.forEach((s) => s.close());
  await app.close();
});

const get = async (path: string, token?: string) => {
  const r = await fetch(`${url}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: (await r.json()) as any };
};
async function player(username: string, team: Team): Promise<string> {
  const r = await fetch(`${url}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: 'secret123' }),
  });
  app.store.setTeam(app.store.playerByName(username)!.id, team);
  return ((await r.json()) as any).token;
}
async function joinGame(token: string) {
  const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  await new Promise<void>((res, rej) => (s.on('connect', () => res()), s.on('connect_error', rej)));
  return s;
}
const spot = (c: Cell) => {
  const [lng, lat] = gridToLngLat(c.x + 0.5, c.y + 0.5, L);
  return { lat, lng, accuracy: 5 };
};
const goTo = (s: Socket, c: Cell) => s.emitWithAck('location', spot(c));
/** Draws a line through these cells on a trip. */
async function draw(token: string, trip: number, cells: Cell[]) {
  const s = await joinGame(token);
  await goTo(s, cells[0]);
  await s.emitWithAck('draw', { on: true, trip });
  for (const c of cells) assert.ok((await goTo(s, c)).ok);
  return s;
}
/** The iPhone app sending what it recorded with the phone locked. */
async function upload(token: string, trip: number, cells: Cell[]) {
  const r = await fetch(`${url}${TRIP_UPLOAD_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ trip, fixes: cells.map((c) => ({ ...spot(c), age: 0 })) }),
  });
  assert.equal(r.status, 200);
}
/** The ring of pixels round a w × h inside whose top-left pixel is `c`, back to where it began. */
function ring(c: Cell, w: number, h: number): Cell[] {
  const x0 = c.x - 1, y0 = c.y - 1, x1 = c.x + w, y1 = c.y + h;
  return [
    ...lineCells({ x: x0, y: y0 }, { x: x1, y: y0 }),
    ...lineCells({ x: x1, y: y0 + 1 }, { x: x1, y: y1 }),
    ...lineCells({ x: x1 - 1, y: y1 }, { x: x0, y: y1 }),
    ...lineCells({ x: x0, y: y1 - 1 }, { x: x0, y: y0 }),
  ];
}
const row = (from: Cell, n: number): Cell[] => Array.from({ length: n }, (_, i) => ({ x: from.x + i, y: from.y }));
const loopsOf = async (token: string, trip: number, last = 0) => (await get(`/api/loops?trip=${trip}&after=${last}`, token)).body.loops as FillEvent[];

let red = '', blue = '';
test('a loop comes with what was drawn inside before, for the player who closed it only', async () => {
  [red, blue] = [await player('wren', 'red'), await player('nova', 'blue')];
  const c = at(0, 0);
  // Blue holds a bit of the inside: three pixels in its second row.
  (await draw(blue, 1, row(at(1, 1), 3))).close();
  const watcher = await joinGame(blue);
  watcher.emit('subscribe', { keys: [`${c.x >> 8}:${c.y >> 8}`] });
  await new Promise((r) => setTimeout(r, 30));
  const others: FillEvent[] = [], own: FillEvent[] = [];
  watcher.on('fill', (ev: FillEvent) => others.push(ev));
  const s = await joinGame(red);
  s.on('fill', (ev: FillEvent) => own.push(ev));
  const cells = ring(c, 5, 4);
  await goTo(s, cells[0]);
  await s.emitWithAck('draw', { on: true, trip: 5 });
  for (const p of cells) await goTo(s, p);
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(own.length, 1);
  const [loop] = own;
  assert.equal(loop.mine, true);
  assert.equal(loop.count, 20);
  assert.deepEqual(loop.before, { step: 1, runs: [c.y + 1, c.x + 1, c.x + 3, TEAM_CODE.blue] });
  assert.equal(others.length, 1);
  assert.equal(others[0].before, undefined, 'nobody else is told');
  assert.equal(others[0].mine, undefined);
  // The server keeps it with the trip, for whoever drew it alone.
  assert.deepEqual(await loopsOf(red, 5), own);
  assert.deepEqual(await loopsOf(red, 5, loop.id), [], 'those the app has shown are left out');
  assert.deepEqual(await loopsOf(red, 6), [], 'another trip');
  assert.deepEqual(await loopsOf(blue, 5), [], 'another player');
  assert.equal((await get('/api/loops?trip=5')).status, 401);
  s.close();
  watcher.close();
});

test('loops closed with the phone locked are kept, in order, also after Stop', async () => {
  const [a, b] = [ring(at(40, 0), 4, 4), ring(at(60, 0), 6, 3)];
  const page = await draw(red, 7, a.slice(0, 6));
  page.disconnect();
  await upload(red, 7, a.slice(6));
  await upload(red, 7, b);
  const missed = await loopsOf(red, 7);
  // (The line between the two loops closes nothing.)
  assert.deepEqual(missed.map((l) => l.count), [16, 18]);
  assert.ok(missed[0].id < missed[1].id);
  assert.equal(missed[0].before, undefined, 'nothing was drawn in there');
  assert.deepEqual(await loopsOf(red, 7, missed[0].id), [missed[1]]);
  const back = await joinGame(red);
  await back.emitWithAck('draw', { on: true, trip: 7 });
  await back.emitWithAck('draw', { on: false });
  assert.deepEqual(await loopsOf(red, 7), missed);
  back.close();
});

test('they are still there after the server has restarted, until the trip is forgotten', async () => {
  const restart = async () => {
    sockets.splice(0).forEach((s) => s.close());
    await app.close();
    await start();
  };
  // (That trip is over; this one goes on, with the phone locked all along.)
  const over = await loopsOf(red, 7);
  assert.equal(over.length, 2);
  (await draw(blue, 8, ring(at(40, 20), 3, 3).slice(0, 5))).disconnect();
  await upload(blue, 8, ring(at(40, 20), 3, 3).slice(5));
  await upload(blue, 8, ring(at(41, 21), 1, 1)); // (inside it: nothing more to fill in)
  const first = await loopsOf(blue, 8);
  assert.deepEqual(first.map((l) => l.count), [9]);
  await restart();
  assert.deepEqual(await loopsOf(red, 7), over);
  assert.deepEqual(await loopsOf(blue, 8), first);
  assert.deepEqual(await loopsOf(red, 8), [], 'only for whoever drew them');
  // More of them on the same trip, closed by the new server, and it restarts again.
  await upload(blue, 8, ring(at(60, 20), 4, 3));
  await restart();
  const both = await loopsOf(blue, 8);
  assert.deepEqual(both.map((l) => l.count), [9, 12]);
  assert.deepEqual(both[0], first[0]);
  assert.ok(both[1].id > both[0].id);
  // Drawn before logging in: they come along to the account, in its team's color.
  const post = async (path: string, body: object) =>
    (await (await fetch(`${url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()) as { token: string; username: string };
  const guest = await post('/api/start', {});
  app.store.setTeam(app.store.playerByName(guest.username)!.id, 'green');
  (await draw(guest.token, 9, ring(at(80, 20), 3, 2))).close();
  assert.deepEqual((await loopsOf(guest.token, 9)).map((l) => l.team), ['green']);
  const { token } = await post('/api/login', { username: 'nova', password: 'secret123', from: guest.token });
  await restart();
  assert.deepEqual((await loopsOf(token, 9)).map((l) => [l.team, l.count]), [['blue', 6]]);
  // They go with their trip: after an hour if it's over.
  const saved = (name: string, trip: number) => app.store.savedLoops(app.store.playerByName(name)!.id, trip).length;
  assert.deepEqual([saved('wren', 7), saved('nova', 8)], [2, 2]);
  const { store } = app;
  store.dropOldTrips(Date.now() - 60_000, Date.now() + 60_000);
  assert.deepEqual([saved('wren', 7), saved('nova', 8)], [0, 2]);
  const id = store.playerByName('nova')!.id;
  store.dropOldTrips(Date.now() + 60_000, Date.now() + 60_000);
  assert.equal(store.savedLoops(id, 8).length, 0);
  assert.equal(store.savedTrips(id).length, 0);
});

test('views for loops: near ones share one, as long as each can still be seen in it', () => {
  let id = 0;
  const loop = (x: number, y: number, w: number, h: number): FillEvent => ({
    id: ++id,
    team: 'red',
    at: [x, y],
    spans: Array.from({ length: h }, (_, i) => [y + i, x, x + w - 1]).flat(),
    step: 1,
    count: w * h,
    big: false,
  });
  const room = { w: 360, h: 500 };
  const a = loop(100, 100, 10, 8);
  assert.deepEqual(loopBox(a), { x0: 99, y0: 99, x1: 110, y1: 108 }, 'the loop round it too');
  assert.deepEqual(planScenes([a], room, 24), [{ loops: [a], box: loopBox(a) }]);
  // One next to it, in the same view; one far away, in a view of its own; whatever order they come in.
  const near = loop(118, 104, 10, 8), far = loop(9000, 100, 30, 30);
  const scenes = planScenes([far, near, a], room, 24);
  assert.deepEqual(scenes.map((s) => s.loops), [[a, near], [far]]);
  assert.deepEqual(scenes[0].box, { x0: 99, y0: 99, x1: 128, y1: 112 });
  // Tiny ones only come along.
  const tiny = loop(112, 100, 2, 2), alone = loop(5000, 100, 1, 3);
  assert.deepEqual(planScenes([tiny, alone], room, 24), []);
  assert.deepEqual(planScenes([a, near, tiny, alone], room, 24).map((s) => s.loops), [[a, near, tiny]]);
  // After many, the biggest, still in order.
  const many = Array.from({ length: 9 }, (_, i) => loop(i * 20_000, 0, 10 + ((i * 4) % 9), 10));
  const shown = planScenes(many, room, 24);
  assert.equal(shown.length, MOST_SCENES);
  const smallest = Math.min(...shown.map((s) => s.loops[0].count));
  assert.ok(many.filter((l) => l.count > smallest).every((l) => shown.some((s) => s.loops[0] === l)));
  assert.deepEqual(shown.map((s) => s.loops[0].id), shown.map((s) => s.loops[0].id).sort((x, y) => x - y));
  // However big: always whole.
  const huge = loop(0, 0, 100_000, 3);
  assert.deepEqual(planScenes([huge], room, 24)[0].box, { x0: -1, y0: -1, x1: 100_000, y1: 3 });
});

test('what a loop looked like before: pixels, or squares of them', () => {
  assert.equal(lookedLike(undefined)(3, 3), 0);
  const pixels = lookedLike({ step: 1, runs: [5, 10, 12, 2, 5, 14, 14, 3, 7, 10, 10, 1] });
  assert.deepEqual([9, 10, 12, 13, 14, 15].map((x) => pixels(x, 5)), [0, 2, 2, 0, 3, 0]);
  assert.deepEqual([pixels(10, 6), pixels(10, 7), pixels(11, 7)], [0, 1, 0]);
  const squares = lookedLike({ step: 4, runs: [2, 1, 1, 4] });
  assert.deepEqual([[3, 8], [4, 8], [7, 11], [8, 11], [7, 12]].map(([x, y]) => squares(x, y)), [0, 4, 4, 0, 0]);
});

test('a loop is taken out of a zoomed-out map tile: what was there before shows, and the trail round it stays', () => {
  const RED = 7, BLUE = 9;
  // At level 21, a tile of zoom 12 has 2 × 2 pixels of the map in each of its own.
  const tile = { z: 12, x: 1, y: 1 };
  const px = new Uint32Array(256 * 256).fill(RED);
  const x0 = 512 + 20, y0 = 512 + 40; // (picture: 10, 20)
  const spans = Array.from({ length: 8 }, (_, i) => [y0 + i, x0, x0 + 8]).flat(); // 9 wide: half of the last one
  takeOut(px, tile, L, [{ spans, step: 1, before: { step: 1, runs: [y0 + 2, x0 + 2, x0 + 3, TEAM_CODE.blue] } }], () => BLUE);
  const p = (x: number, y: number) => px[y * 256 + x];
  assert.deepEqual([p(9, 20), p(10, 19), p(10, 20), p(13, 23), p(14, 20), p(10, 24)], [RED, RED, 0, 0, RED, RED]);
  assert.deepEqual([p(10, 21), p(11, 21), p(12, 21)], [0, BLUE, 0]);
  assert.equal(px.filter((c) => c === 0).length, 4 * 4 - 1);
});

// ---- the time-lapse, zoomed out ----
const box = (a: Cell, b: Cell) => `x0=${a.x}&y0=${a.y}&x1=${b.x}&y1=${b.y}`;
const lapse = async (a: Cell, b: Cell, step: number) => (await get(`/api/edits?${box(a, b)}&step=${step}`)).body as History;

test('the time-lapse of any part of the map, in squares: each change of color once, oldest first', async () => {
  const c = at(1000, 1000);
  const corner = { x: c.x & ~7, y: c.y & ~7 };
  const p = (dx: number, dy: number): Cell => ({ x: corner.x + dx, y: corner.y + dy });
  // (Times are saved to a tenth of a second.)
  (await draw(red, 20, row(p(0, 0), 16))).close();
  await new Promise((r) => setTimeout(r, 150));
  (await draw(blue, 21, row(p(4, 1), 8))).close();
  await new Promise((r) => setTimeout(r, 150));
  const s = await draw(red, 22, ring(p(1, 9), 5, 5));
  s.close();
  const [a, b] = [p(-8, -8), p(31, 31)];

  const pixels = await lapse(a, b, 1);
  assert.equal(pixels.step, 1);
  assert.deepEqual(pixels.edits, (await get(`/api/edits?${box(a, b)}`)).body.edits, 'close up: as in the versions before');

  const { step, edits } = await lapse(a, b, 8);
  assert.equal(step, 8);
  const sq = (dx: number, dy: number) => [corner.x / 8 + dx, corner.y / 8 + dy];
  // Red goes through two squares; blue takes both; red closes a loop in the one below.
  assert.deepEqual(edits.map((e) => [...e.slice(0, 3)]), [
    [...sq(0, 0), TEAM_COLORS.red],
    [...sq(1, 0), TEAM_COLORS.red],
    [...sq(0, 0), TEAM_COLORS.blue],
    [...sq(1, 0), TEAM_COLORS.blue],
    [...sq(0, 1), TEAM_COLORS.red],
  ]);
  assert.ok(edits.every((e, i) => !i || e[3] >= edits[i - 1][3]));

  // The whole world: as big as squares have to be, whatever is asked for.
  const world = await lapse({ x: 0, y: 0 }, { x: 2 ** L - 1, y: 2 ** L - 1 }, 1);
  assert.equal(world.step, 2 ** L / 2048);
  assert.ok(world.edits.length > 0);
  assert.equal(world.edits.at(-1)![2], TEAM_COLORS.red, 'red drew last');
  const one = await lapse({ x: 0, y: 0 }, { x: 2 ** L - 1, y: 2 ** L - 1 }, 2 ** 60);
  assert.equal(one.step, 2 ** L, 'at most one square');
  assert.ok(one.edits.every((e) => e[0] === 0 && e[1] === 0));
  assert.deepEqual(one.edits.map((e) => e[2]).slice(0, 3), [TEAM_COLORS.blue, TEAM_COLORS.red, TEAM_COLORS.blue], 'each time another team drew');

  // Installed versions ask without squares, and are told as they were that it's too big an area.
  const old = await get(`/api/edits?${box({ x: 0, y: 0 }, { x: 10_000, y: 10 })}`);
  assert.deepEqual([old.status, old.body.error], [400, 'Zoom in further to replay this area.']);
  assert.equal((await get('/api/edits?x0=5&y0=0&x1=1&y1=9&step=4')).status, 400);
});

test('a time-lapse with too many changes to play comes in bigger squares', async () => {
  const { TimeLapses } = await import('../server/lapse.js');
  const area = { x0: 0, y0: 0, x1: 2 ** L - 1, y1: 2 ** L - 1, step: 2 ** 11 };
  const c = at(1000, 1000);
  const near = { x0: c.x - 64, y0: c.y - 64, x1: c.x + 63, y1: c.y + 63, step: 1 };
  const all = await new TimeLapses(app.store, 1e6).of(near);
  assert.equal(all.step, 1);
  const fewer = await new TimeLapses(app.store, 20).of(near);
  assert.ok(fewer.step > 1 && fewer.edits.length <= 20 && fewer.edits.length > 0, `${fewer.edits.length} in squares of ${fewer.step}`);
  // Even a single square may change too often: then its last changes.
  const last = await new TimeLapses(app.store, 2).of(area);
  assert.equal(last.edits.length, 2);
  assert.equal(last.edits.at(-1)![2], TEAM_COLORS.red);
  // Read by rows of the map or stroke by stroke, it is the same.
  const strip = await new TimeLapses(app.store, 1e6).of({ ...area, y0: c.y - 5000, y1: c.y + 5000, step: 256 });
  const whole = await new TimeLapses(app.store, 1e6).of({ ...area, step: 2048 });
  const hours = (edits: EditTuple[]) => new Set(edits.map((e) => `${e[2]} ${Math.floor(e[3] / LAPSE_HOUR_MS)}`));
  assert.ok([...hours(whole.edits)].every((h) => hours(strip.edits).has(h)));
});

test('loop ids go up after the server has restarted too, so the app knows which ones it has shown', async () => {
  const [last] = (await loopsOf(red, 22)).slice(-1);
  assert.ok(last);
  sockets.splice(0).forEach((s) => s.close());
  await app.close();
  await start();
  (await draw(red, 30, ring(at(120, 0), 4, 4))).close();
  const [next] = await loopsOf(red, 30);
  assert.ok(next.id > last.id);
});
