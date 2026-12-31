import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { io as connect, type Socket } from 'socket.io-client';
import { StreakAlerts } from '../server/alerts.js';
import { createApp } from '../server/app.js';
import { Store } from '../server/db.js';
import type { PushNote, PushResult } from '../server/push.js';
import { dayBySun, isZone, knownZone, timeIn } from '../server/zones.js';
import { gridToLngLat, lngLatToCell, type Cell } from '../shared/grid.js';
import type { PlayerStats } from '../shared/protocol.js';
import { dayNumber, localDay, streakOn } from '../shared/streak.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-streaks-'));
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const jan = (day: number) => dayNumber(2027, 1, day);

test('days are numbered by the calendar, wherever the phone is', () => {
  assert.equal(dayNumber(1970, 1, 2), 1);
  assert.equal(dayNumber(2027, 3, 1) - dayNumber(2027, 2, 28), 1);
  assert.equal(localDay(new Date(2027, 0, 5, 0, 1)), jan(5));
  assert.equal(localDay(new Date(2027, 0, 5, 23, 59)), jan(5));

  const at = Date.UTC(2027, 0, 5, 15, 0);
  assert.deepEqual(timeIn('UTC', at), { day: jan(5), hour: 15 });
  assert.deepEqual(timeIn('America/New_York', at), { day: jan(5), hour: 10 });
  assert.deepEqual(timeIn('Asia/Tokyo', at), { day: jan(6), hour: 0 }, 'midnight is hour 0');
  assert.deepEqual(timeIn('Pacific/Auckland', Date.UTC(2026, 11, 31, 12, 0)), { day: jan(1), hour: 1 }, 'and a new year');
  assert.deepEqual([isZone('Europe/Paris'), isZone('Moon/Base'), isZone(''), isZone(7), isZone('x'.repeat(65))], [true, false, false, false, false]);
  assert.equal(knownZone('Moon/Base'), 'UTC');
  // Without a time zone: by the sun. 10 in the evening in New York is the next day in London already.
  assert.equal(dayBySun(-74, Date.UTC(2027, 0, 6, 3, 0)), jan(5));
  assert.equal(dayBySun(0, Date.UTC(2027, 0, 6, 3, 0)), jan(6));
  assert.equal(dayBySun(139.7, Date.UTC(2027, 0, 5, 15, 0)), jan(6));
});

test('a streak lasts until a whole day went by without drawing', () => {
  const s = { days: 4, last: jan(5) };
  assert.deepEqual(streakOn(s, jan(5)), { days: 4, done: true });
  assert.deepEqual(streakOn(s, jan(6)), { days: 4, done: false }, 'there is still today');
  assert.deepEqual(streakOn(s, jan(7)), { days: 0, done: false });
  assert.deepEqual(streakOn(s, jan(4)), { days: 4, done: true }, 'flew west: it is yesterday again');
  assert.deepEqual([streakOn(null, jan(5)), streakOn(undefined, jan(5))], [{ days: 0, done: false }, { days: 0, done: false }]);
});

test('counting days in a row', () => {
  const store = new Store(join(dir, 'count.db'), 21);
  const { id } = store.createPlayer('Ann', null);
  const drew = (day: number) => {
    store.recordProgress(id, { painted: 1 }, day);
    const s = store.streak(id)!, p = store.progress(id);
    return [s.days, s.last - jan(0), p.streak, p.days];
  };
  assert.equal(store.streak(id), null);
  store.recordProgress(id, { painted: 5 });
  assert.equal(store.streak(id), null, 'no day given (a big loop still filling in)');
  assert.deepEqual(drew(jan(1)), [1, 1, 1, 1]);
  assert.deepEqual(drew(jan(1)), [1, 1, 1, 1], 'once a day');
  assert.deepEqual(drew(jan(2)), [2, 2, 2, 2]);
  assert.deepEqual(drew(jan(3)), [3, 3, 3, 3]);
  assert.deepEqual(drew(jan(5)), [1, 5, 3, 4], 'skipped a day: from 1 again; the longest is kept');
  // Drawn before midnight on the 4th with the phone offline, and sent only now: the gap is closed.
  assert.deepEqual(drew(jan(4)), [2, 5, 3, 5]);
  assert.deepEqual(drew(jan(6)), [3, 6, 3, 6]);
  assert.deepEqual(drew(jan(7)), [4, 7, 4, 7]);
  assert.deepEqual(drew(jan(5)), [4, 7, 4, 7]);
  assert.equal(store.progress(id).painted, 14);
  store.deletePlayer(id);
  assert.equal(store.streak(id), null);
  store.close();
});

test('players from before there were streaks start with the days they had drawn on', () => {
  const path = join(dir, 'before.db');
  const store = new Store(path, 21);
  const [ann, ben, cleo] = ['Ann', 'Ben', 'Cleo'].map((n) => store.createPlayer(n, null));
  store.addPushDevice(ann.token, 'a'.repeat(64), ann.id, 'Europe/Paris', ['land', 'streak']);
  store.close();
  // As version 1.1 of the game left it.
  const db = new DatabaseSync(path);
  db.exec(`
    DROP TABLE streaks;
    ALTER TABLE push_devices DROP COLUMN kinds;
    INSERT INTO progress_marks (player_id, kind, mark) VALUES (${ann.id}, 'days', 10), (${ann.id}, 'days', 11), (${ann.id}, 'days', 12), (${ann.id}, 'days', 13),
      (${ann.id}, 'days', 20), (${ann.id}, 'days', 21), (${ben.id}, 'days', 7), (${ben.id}, 'places', 8);
    INSERT INTO progress (player_id, stat, value) VALUES (${ann.id}, 'days', 6), (${ben.id}, 'days', 1);
  `);
  db.close();
  for (const time of ['upgraded', 'opened again']) {
    const s = new Store(path, 21);
    assert.deepEqual(s.streak(ann.id), { days: 2, last: 21 }, time);
    assert.deepEqual([s.progress(ann.id).streak, s.progress(ann.id).days], [4, 6], 'the longest, back then');
    assert.deepEqual([s.streak(ben.id), s.progress(ben.id).streak], [{ days: 1, last: 7 }, 1]);
    assert.deepEqual([s.streak(cleo.id), s.progress(cleo.id).streak], [null, 0]);
    // Their phones go on getting what they asked for, and nothing else.
    assert.deepEqual([s.hasPushDevice(ann.id), s.hasPushDevice(ann.id, 'streak')], [true, false]);
    s.close();
  }
  const s = new Store(path, 21);
  s.recordProgress(ann.id, { painted: 1 }, 22);
  assert.deepEqual(s.streak(ann.id), { days: 3, last: 22 }, 'and it goes on');
  s.close();
});

test('the reminder: in the evening, once, and only when a streak is about to end', async () => {
  const store = new Store(join(dir, 'remind.db'), 21);
  const ann = store.createPlayer('Ann', null);
  const device = 'a'.repeat(64);
  const sent: PushNote[] = [];
  let says: PushResult = 'sent';
  /** By the clock in New York (5 hours behind). */
  let now = 0;
  const at = (day: number, hour: number, minute = 0) => (now = Date.UTC(2027, 0, day, hour + 5, minute));
  const alerts = new StreakAlerts(store, { ready: true, send: async (_, note) => (sent.push(note), says) }, {}, () => now);
  const told = async () => {
    const before = sent.length;
    await alerts.tick();
    return sent.slice(before).map((n) => n.title);
  };
  const drewOn = (...days: number[]) => days.forEach((d) => store.recordProgress(ann.id, { painted: 1 }, jan(d)));
  const wants = (...kinds: ('land' | 'streak')[]) => store.addPushDevice(ann.token, device, ann.id, 'America/New_York', kinds);

  drewOn(1);
  wants('land', 'streak');
  at(2, 19);
  assert.deepEqual(await told(), [], 'one day is not a streak yet');
  drewOn(2, 3);
  at(3, 19);
  assert.deepEqual(await told(), [], 'drew today');
  at(4, 17, 59);
  assert.deepEqual(await told(), [], 'there is time');
  at(4, 18);
  assert.deepEqual(await told(), ['Your 3-day streak ends at midnight']);
  assert.deepEqual(sent.at(-1), { title: 'Your 3-day streak ends at midnight', body: 'Draw something today to make it 4 days.', kind: 'streak' });
  at(4, 18, 30);
  assert.deepEqual(await told(), [], 'once');
  // They drew after all; the next evening is a new one. Apple can't be reached at first.
  drewOn(4);
  at(5, 18);
  says = 'later';
  assert.equal((await told()).length, 1);
  says = 'sent';
  at(5, 18, 5);
  assert.deepEqual(await told(), [], 'not at once again');
  at(5, 18, 11);
  assert.deepEqual(await told(), ['Your 4-day streak ends at midnight']);
  at(6, 18);
  assert.deepEqual(await told(), [], 'over');

  // Too late in the evening (the server was off), or not asked for: nothing.
  drewOn(7, 8);
  at(9, 21);
  assert.deepEqual(await told(), []);
  wants('land');
  at(9, 19);
  assert.deepEqual(await told(), [], 'only alerts about land');
  assert.deepEqual([store.hasPushDevice(ann.id), store.hasPushDevice(ann.id, 'streak')], [true, false]);
  wants('streak');
  assert.deepEqual([store.hasPushDevice(ann.id), store.hasPushDevice(ann.id, 'streak')], [false, true]);
  says = 'gone';
  assert.equal((await told()).length, 1);
  assert.deepEqual(store.pushDevices(ann.id, 'streak'), [], 'that phone has no Paper.irl any more');
  store.close();
});

test('playing: days go by the clock on the phone, also for what it sends later', async () => {
  // 11 in the evening in New York, on the 5th: the 6th in London.
  let now = Date.UTC(2027, 0, 6, 4, 0);
  const app = createApp({
    port: 0, dbPath: join(dir, 'play.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
    devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, now: () => now,
  });
  const url = `http://localhost:${await app.listen()}`;
  const sockets: Socket[] = [];
  try {
    const post = async (path: string, body: object, token?: string) => {
      const r = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as any };
    };
    const token = (await post('/api/register', { username: 'Ann', password: 'secret123' })).body.token as string;
    const me = async () => (await (await fetch(`${url}/api/me`, { headers: { authorization: `Bearer ${token}` } })).json()) as PlayerStats;
    assert.equal((await me()).streak, null);
    const join1 = async (zone?: unknown) => {
      const s = connect(url, { auth: { token, zone }, transports: ['websocket'], forceNew: true });
      sockets.push(s);
      await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
      return s;
    };
    const home = lngLatToCell(-72, 40, 21);
    /** Draws a few pixels to the east; `age`: how long ago that was. */
    let y = home.y;
    const drew = async (s: Socket, { age = 0, again = false } = {}) => {
      if (!again) y += 3;
      const cells: Cell[] = [0, 1, 2].map((i) => ({ x: home.x + i, y }));
      assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
      for (const c of cells) {
        const [lng, lat] = gridToLngLat(c.x + 0.5, c.y + 0.5, 21);
        const r = await s.emitWithAck('location', { lat, lng, accuracy: 5, ...(age && { age }) });
        assert.ok(r.ok && r.drawn, JSON.stringify(r));
      }
      await s.emitWithAck('draw', { on: false });
      return (await me()).streak;
    };
    const s = await join1('America/New_York');
    const got: PlayerStats[] = [];
    s.on('me', (m: PlayerStats) => got.push(m));
    assert.deepEqual(await drew(s), { days: 1, last: jan(5) });
    assert.deepEqual(got.at(-1)!.streak, { days: 1, last: jan(5) }, 'told as they draw');
    now += 90 * MIN; // half past midnight
    assert.deepEqual(await drew(s), { days: 2, last: jan(6) });
    // Along their own trail only: nothing new turns their color, but they were out drawing.
    now += DAY;
    const before = (await me()).progress!;
    assert.deepEqual(await drew(s, { again: true }), { days: 3, last: jan(7) });
    const after = (await me()).progress!;
    assert.deepEqual([after.painted, after.days, after.streak], [before.painted, 3, 3]);
    // Just turning drawing on there, without going anywhere, isn't drawing.
    now += DAY;
    await s.emitWithAck('draw', { on: true });
    const [lng, lat] = gridToLngLat(home.x + 0.5, y + 0.5, 21);
    assert.equal((await s.emitWithAck('location', { lat, lng, accuracy: 5 })).ok, true);
    await s.emitWithAck('draw', { on: false });
    assert.deepEqual((await me()).streak, { days: 3, last: jan(7) });
    // The 8th was drawn on without a connection, and arrives on the 9th in the morning.
    now += DAY + 10 * HOUR;
    assert.deepEqual(await drew(s, { age: 12 * HOUR }), { days: 4, last: jan(8) });
    assert.deepEqual(await drew(s), { days: 5, last: jan(9) });

    // An older version of the app says no time zone: by the sun there.
    const ben = (await post('/api/register', { username: 'Ben', password: 'secret123' })).body.token as string;
    const old = connect(url, { auth: { token: ben }, transports: ['websocket'], forceNew: true });
    sockets.push(old);
    await new Promise<void>((ok) => old.on('connect', ok));
    now = Date.UTC(2027, 0, 12, 3, 0); // the 12th in London, late on the 11th there
    await old.emitWithAck('draw', { on: true });
    await old.emitWithAck('location', { ...spot(home), accuracy: 5 });
    const bens = (await (await fetch(`${url}/api/me`, { headers: { authorization: `Bearer ${ben}` } })).json()) as PlayerStats;
    assert.deepEqual(bens.streak, { days: 1, last: jan(11) });
    // On their profile, others see how many days it is, but not the day they last drew, nor what else they did.
    const seen = async (name: string) => (await (await fetch(`${url}/api/players/${name}`)).json()) as PlayerStats;
    const anns = await seen('Ann');
    assert.deepEqual([anns.streakDays, anns.streak, anns.progress], [0, undefined, undefined], 'over: last drawn on the 9th');
    assert.equal((await me()).streakDays, undefined, 'your own comes with its last day');
    // Ben's zone isn't known, so his lasts until the 12th is over everywhere: at noon on the 13th in London.
    const bensOnThe = async (day: number, hour: number) => ((now = Date.UTC(2027, 0, day, hour)), (await seen('Ben')).streakDays);
    assert.deepEqual([await bensOnThe(12, 3), await bensOnThe(13, 11), await bensOnThe(13, 12)], [1, 1, 0]);
    await post('/api/register', { username: 'Cleo', password: 'secret123' });
    assert.equal((await seen('Cleo')).streakDays, 0, 'never drew');
    // A made-up time zone is not used.
    const odd = await join1('Moon/Base');
    now += 10 * DAY;
    assert.deepEqual(await drew(odd), { days: 1, last: jan(23) });
    // Ann's days end at midnight in New York, for whoever looks: until the 24th is over there.
    const annsAt = async (at: number) => ((now = at), (await seen('Ann')).streakDays);
    assert.deepEqual([await annsAt(Date.UTC(2027, 0, 25, 4, 59)), await annsAt(Date.UTC(2027, 0, 25, 5, 0))], [1, 0]);
  } finally {
    for (const s of sockets) s.close();
    await app.close();
  }
});

/** The middle of a cell, as a location. */
function spot(c: Cell) {
  const [lng, lat] = gridToLngLat(c.x + 0.5, c.y + 0.5, 21);
  return { lat, lng };
}
