import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { DrawingShape, SHAPE_SIDE } from '../shared/drawing.js';
import { gridToLngLat, lngLatToCell, type Cell, type Span } from '../shared/grid.js';
import { TRIP_UPLOAD_PATH, type Drawing, type LocationStatus, type TripUploadReply } from '../shared/protocol.js';

/** Every pixel round a square, clockwise from its top left. */
const around = (x: number, y: number, side: number): Cell[] => {
  const out: Cell[] = [];
  for (let i = 0; i < side - 1; i++) out.push({ x: x + i, y });
  for (let i = 0; i < side - 1; i++) out.push({ x: x + side - 1, y: y + i });
  for (let i = side - 1; i > 0; i--) out.push({ x: x + i, y: y + side - 1 });
  for (let i = side - 1; i >= 0; i--) out.push({ x, y: y + i });
  return out;
};
const inside = (x: number, y: number, side: number): Span[] => Array.from({ length: side - 2 }, (_, i) => [y + 1 + i, x + 1, x + side - 2]);

test('a shape: the trail and what is filled in, with nothing around it', () => {
  const s = new DrawingShape();
  assert.deepEqual(s.rows(), []);
  s.addTrail([]);
  s.addInside([]);
  assert.deepEqual(s.rows(), []);
  s.addTrail([{ x: 1000, y: 2000 }]);
  assert.deepEqual(s.rows(), ['#']);
  s.addTrail(around(1000, 2000, 5));
  s.addInside(inside(1000, 2000, 5));
  s.addTrail([{ x: 1005, y: 2002 }, { x: 1006, y: 2002 }]);
  assert.deepEqual(s.rows(), [
    '#####..', //
    '#ooo#..',
    '#ooo###',
    '#ooo#..',
    '#####..',
  ]);
  // Crossing what is filled in, the trail shows.
  s.addTrail([{ x: 1001, y: 2001 }, { x: 1002, y: 2002 }, { x: 1003, y: 2003 }]);
  assert.equal(s.rows()[1], '##oo#..');
});

test('it grows any way, with no pixel lost as long as they all fit', () => {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1]]) {
    const s = new DrawingShape();
    for (let i = 0; i < SHAPE_SIDE; i++) s.addTrail([{ x: 5000 + dx * i, y: 7000 + dy * i }]);
    const rows = s.rows();
    assert.equal(rows.length, dy ? SHAPE_SIDE : 1, `${dx},${dy}`);
    assert.equal(rows[0].length, dx ? SHAPE_SIDE : 1);
    assert.equal(rows.join('').replaceAll('.', '').length, SHAPE_SIDE);
    // One more, and its blocks are twice as wide.
    s.addTrail([{ x: 5000 + dx * SHAPE_SIDE, y: 7000 + dy * SHAPE_SIDE }]);
    assert.ok(Math.max(s.rows().length, s.rows()[0].length) <= SHAPE_SIDE / 2 + 1);
  }
});

test('step by step or all at once: the same shape, however big', () => {
  for (const side of [40, 300, 5000]) {
    const path = around(1_000_000, 700_000, side);
    const [whole, steps, fillFirst] = [new DrawingShape(), new DrawingShape(), new DrawingShape()];
    whole.addTrail(path);
    whole.addInside(inside(1_000_000, 700_000, side));
    for (let i = 0; i < path.length; i += 7) steps.addTrail(path.slice(i, i + 7));
    steps.addInside(inside(1_000_000, 700_000, side));
    fillFirst.addInside(inside(1_000_000, 700_000, side));
    fillFirst.addTrail(path);
    const rows = whole.rows();
    assert.deepEqual(steps.rows(), rows, String(side));
    assert.deepEqual(fillFirst.rows(), rows, String(side));
    // Still a square, closed and full: a frame of trail, and only filled land inside.
    assert.ok(rows.length <= SHAPE_SIDE && rows.length > (side > SHAPE_SIDE ? SHAPE_SIDE / 2 : side - 1), `${rows.length} rows`);
    assert.equal(rows.length, rows[0].length);
    assert.match(rows[0], /^#+$/);
    assert.match(rows.at(-1)!, /^#+$/);
    for (const r of rows.slice(1, -1)) assert.match(r, /^#o+#$/);
  }
});

test('the biggest loop there could be takes no time to speak of', () => {
  const s = new DrawingShape();
  const spans: Span[] = Array.from({ length: 500_000 }, (_, i) => [200_000 + i, 100_000, 1_500_000]);
  const from = performance.now();
  s.addInside(spans);
  assert.ok(performance.now() - from < 500, `${Math.round(performance.now() - from)} ms`);
  assert.ok(s.rows().every((r) => /^o+$/.test(r)));
});

test('a saved shape goes on where it was', () => {
  for (const side of [2, 40, 300, 5000]) {
    const path = around(1_000_000, 700_000, side);
    const half = path.length >> 1;
    const [whole, before] = [new DrawingShape(), new DrawingShape()];
    whole.addTrail(path);
    whole.addInside(inside(1_000_000, 700_000, side));
    before.addTrail(path.slice(0, half));
    const saved = before.save();
    assert.ok(saved.length < 4200, `${saved.length} bytes`);
    // (As the database gives it back: somewhere in a bigger piece of memory.)
    const inMemory = new Uint8Array(saved.length + 3);
    inMemory.set(saved, 3);
    const after = DrawingShape.saved(inMemory.subarray(3))!;
    assert.deepEqual(after.rows(), before.rows());
    after.addTrail(path.slice(half));
    after.addInside(inside(1_000_000, 700_000, side));
    assert.deepEqual(after.rows(), whole.rows(), String(side));
  }
  assert.equal(DrawingShape.saved(new Uint8Array(10)), null, 'not a shape');
});

test('the server keeps the shape of a trip, for the player who drew it', async () => {
  let now = Date.now();
  const dbPath = join(mkdtempSync(join(tmpdir(), 'paperirl-drawing-')), 'drawing.db');
  const start = () =>
    createApp({
      port: 0, dbPath, gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
      devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, now: () => now,
    });
  let app = start();
  let url = `http://localhost:${await app.listen()}`;
  const sockets: Socket[] = [];
  try {
    const signUp = async (username: string) => {
      const r = await fetch(`${url}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'secret123' }) });
      return ((await r.json()) as { token: string }).token;
    };
    const drawing = async (trip: unknown, token?: string) => {
      const r = await fetch(`${url}/api/drawing?trip=${trip}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
      return { status: r.status, body: (await r.json()) as Partial<Drawing> };
    };
    const online = async (token: string) => {
      const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
      sockets.push(s);
      await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
      return s;
    };
    const home = lngLatToCell(-72, 40, 21);
    const fix = (x: number, y: number) => {
      const [lng, lat] = gridToLngLat(home.x + x + 0.5, home.y + y + 0.5, 21);
      return { lat, lng, accuracy: 5 };
    };
    /** How far the device has counted since Start. */
    let meters = 0;
    const go = async (s: Socket, ...to: [number, number][]) => {
      for (const [x, y] of to) {
        const r: LocationStatus = await s.emitWithAck('location', fix(x, y));
        assert.ok(r.ok && r.drawn);
        meters += r.drawn.meters;
      }
    };
    const [ann, ben] = [await signUp('Ann'), await signUp('Ben')];
    const s = await online(ann);
    await s.emitWithAck('draw', { on: true, trip: 11 });
    assert.equal((await drawing(11, ann)).status, 404, 'nothing drawn yet');
    await go(s, [0, 0], [4, 0], [4, 3]);
    assert.ok(meters > 80);
    assert.deepEqual((await drawing(11, ann)).body, { rows: ['#####', '....#', '....#', '....#'], meters }, 'and nothing else about it');
    // The phone is locked: the app sends the rest itself, and that closes the loop.
    const sent = await fetch(url + TRIP_UPLOAD_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ann}` },
      body: JSON.stringify({ trip: 11, fixes: [{ ...fix(0, 3), age: 0 }, { ...fix(0, 0), age: 0 }] }),
    });
    const reply = (await sent.json()) as TripUploadReply;
    assert.ok(reply.ok && reply.drawn.length === 2);
    for (const d of reply.drawn) meters += d.meters;
    const loop = ['#####', '#ooo#', '#ooo#', '#####'];
    assert.deepEqual((await drawing(11, ann)).body, { rows: loop, meters });
    await s.emitWithAck('draw', { on: false });
    assert.deepEqual((await drawing(11, ann)).body.rows, loop, 'still there after Stop');
    assert.deepEqual([(await drawing(11, ben)).status, (await drawing(11)).status], [404, 401], 'only for them');
    for (const other of [12, 'x', '', 'NaN']) assert.equal((await drawing(other, ann)).status, 404);

    // Something they had walked without a connection comes after Stop: part of the same drawing.
    await s.emitWithAck('draw', { on: true, trip: 11 });
    await go(s, [0, 0], [-2, 0]);
    await s.emitWithAck('draw', { on: false });
    const longer = ['#######', '..#ooo#', '..#ooo#', '..#####'];
    assert.deepEqual((await drawing(11, ann)).body, { rows: longer, meters });

    // The next trip, over land that is their color already: a drawing of its own. Then only that one is kept.
    await s.emitWithAck('draw', { on: true, trip: 12 });
    await go(s, [0, 0], [2, 0]);
    assert.deepEqual([(await drawing(12, ann)).body.rows, (await drawing(11, ann)).body.rows], [['###'], longer]);
    // (Cut off, and carried on over a new connection.)
    s.disconnect();
    const s2 = await online(ann);
    await s2.emitWithAck('draw', { on: true, trip: 12 });
    await go(s2, [2, 2]);
    await s2.emitWithAck('draw', { on: false });
    assert.deepEqual((await drawing(12, ann)).body.rows, ['###', '..#', '..#']);
    assert.equal((await drawing(11, ann)).status, 404);
    // For an hour. (One that isn't over goes on for longer: a phone can be without a connection for a while.)
    const b = await online(ben);
    await b.emitWithAck('draw', { on: true, trip: 5 });
    await go(b, [50, 50]);
    now += 59 * 60_000;
    app.forgetTrips();
    assert.deepEqual([(await drawing(12, ann)).status, (await drawing(5, ben)).status], [200, 200]);
    now += 2 * 60_000;
    app.forgetTrips();
    assert.deepEqual([(await drawing(12, ann)).status, (await drawing(5, ben)).status], [404, 200]);
    now += 24 * 60 * 60_000;
    app.forgetTrips();
    assert.equal((await drawing(5, ben)).status, 404);

    // The server restarts on the way: nothing is missing, and the drawing goes on.
    const restart = async () => {
      await app.close();
      app = start();
      url = `http://localhost:${await app.listen()}`;
    };
    meters = 0;
    await b.emitWithAck('draw', { on: true, trip: 6 });
    await go(b, [60, 60], [64, 60]);
    assert.equal((await drawing(6, ben)).body.meters, meters);
    b.disconnect();
    await restart();
    assert.deepEqual((await drawing(6, ben)).body, { rows: ['#####'], meters }, 'before the app is back, too');
    assert.equal((await drawing(6, ann)).status, 404, 'only for them');
    const b2 = await online(ben);
    await b2.emitWithAck('draw', { on: true, trip: 6 });
    await go(b2, [64, 60], [64, 62]);
    assert.deepEqual((await drawing(6, ben)).body, { rows: ['#####', '....#', '....#'], meters });

    // The new server is up before the old one has stopped: what the old one still draws counts too.
    const old = app;
    app = start();
    url = `http://localhost:${await app.listen()}`;
    await go(b2, [62, 62]);
    b2.disconnect();
    await old.close();
    const b3 = await online(ben);
    await b3.emitWithAck('draw', { on: true, trip: 6 });
    await go(b3, [62, 62], [60, 62]);
    const wide = { rows: ['#####', '....#', '#####'], meters };
    assert.deepEqual((await drawing(6, ben)).body, wide);

    // After Stop, too: for an hour from then.
    await b3.emitWithAck('draw', { on: false });
    b3.disconnect();
    await restart();
    assert.deepEqual((await drawing(6, ben)).body, wide);
    // (With the phone locked, the app goes on by itself.)
    await restart();
    const more = await fetch(url + TRIP_UPLOAD_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ben}` },
      body: JSON.stringify({ trip: 6, fixes: [{ ...fix(60, 62), age: 0 }, { ...fix(60, 63), age: 0 }] }),
    });
    assert.equal(more.status, 200);
    assert.deepEqual((await drawing(6, ben)).body.rows, [...wide.rows, '#....']);
    // Then nothing of it is left.
    const saved = () => app.store.savedTrips(app.store.playerByName('Ben')!.id).length;
    assert.ok(saved());
    now += 25 * 60 * 60_000;
    app.forgetTrips();
    assert.equal(saved(), 0);
    await restart();
    assert.equal((await drawing(6, ben)).status, 404);
  } finally {
    for (const s of sockets) s.disconnect();
    await app.close();
  }
});
