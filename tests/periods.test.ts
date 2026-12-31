/**
 * The leaderboards' time frames: today, this week, this month and this year, each since it began where
 * the player is (periodStart in server/zones.ts), and since when for apps from before that.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import type { PlaceInfo } from '../server/places.js';
import { periodStart } from '../server/zones.js';
import { lngLatToCell } from '../shared/grid.js';
import { PERIODS, type AreaMap, type Leaderboard, type Period } from '../shared/protocol.js';

const HOUR = 3600_000;
const NY = 'America/New_York';
const iso = (period: Period, zone: string, at: string) => new Date(periodStart(period, zone, Date.parse(at))).toISOString();

test('each time frame began at midnight where the player is: today, on Monday, on the 1st, on January 1', () => {
  // A Thursday, 3 in the afternoon in New York.
  const at = '2027-05-20T19:00:00Z';
  assert.equal(iso('day', NY, at), '2027-05-20T04:00:00.000Z');
  assert.equal(iso('week', NY, at), '2027-05-17T04:00:00.000Z', 'Monday');
  assert.equal(iso('month', NY, at), '2027-05-01T04:00:00.000Z');
  assert.equal(iso('year', NY, at), '2027-01-01T05:00:00.000Z', 'in winter time');
  assert.equal(periodStart('all', NY, Date.parse(at)), 0);
  // It's Friday in Auckland already.
  assert.equal(iso('day', 'Pacific/Auckland', at), '2027-05-20T12:00:00.000Z');
});

test('a time frame begins the moment the one before is over', () => {
  assert.equal(iso('day', NY, '2027-05-20T03:59:59Z'), '2027-05-19T04:00:00.000Z');
  assert.equal(iso('day', NY, '2027-05-20T04:00:00Z'), '2027-05-20T04:00:00.000Z');
  // Sunday is the week's last day.
  assert.equal(iso('week', NY, '2027-05-24T03:59:59Z'), '2027-05-17T04:00:00.000Z');
  assert.equal(iso('week', NY, '2027-05-24T04:00:00Z'), '2027-05-24T04:00:00.000Z');
  // New Year's Day 2027 is a Friday: its week began in the old year.
  assert.equal(iso('year', NY, '2027-01-01T05:00:00Z'), '2027-01-01T05:00:00.000Z');
  assert.equal(iso('month', NY, '2027-01-01T05:00:00Z'), '2027-01-01T05:00:00.000Z');
  assert.equal(iso('week', NY, '2027-01-01T05:00:00Z'), '2026-12-28T05:00:00.000Z');
  assert.equal(iso('year', NY, '2027-01-01T04:59:59Z'), '2026-01-01T05:00:00.000Z');
});

test('midnight is found on the days the clocks change, and between whole hours', () => {
  // New York's clocks change at 2 in the morning, on March 14 and November 7.
  assert.equal(iso('day', NY, '2027-03-14T20:00:00Z'), '2027-03-14T05:00:00.000Z');
  assert.equal(iso('day', NY, '2027-11-07T20:00:00Z'), '2027-11-07T04:00:00.000Z');
  // In Beirut they go from midnight straight to 1: that day begins at 1.
  assert.equal(iso('day', 'Asia/Beirut', '2027-03-28T12:00:00Z'), '2027-03-27T22:00:00.000Z');
  assert.equal(iso('day', 'Asia/Kolkata', '2027-05-20T19:00:00Z'), '2027-05-20T18:30:00.000Z');
  assert.equal(iso('day', 'Pacific/Kiritimati', '2027-05-20T19:00:00Z'), '2027-05-20T10:00:00.000Z', 'the first to have a new day');
  assert.equal(iso('day', 'Pacific/Pago_Pago', '2027-05-20T10:59:00Z'), '2027-05-19T11:00:00.000Z', 'and the last');
});

// ---- on the leaderboards ----
const PARIS = { lat: 48.8584, lng: 2.2945 };
const home = lngLatToCell(PARIS.lng, PARIS.lat, 21);
const fakePlaces = async (): Promise<PlaceInfo> => ({
  city: { key: 'city:fr::paris', name: 'Paris', osm: 'R1' },
  country: { key: 'country:fr', name: 'France' },
});
const square: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[2.2, 48.8], [2.4, 48.8], [2.4, 48.9], [2.2, 48.9], [2.2, 48.8]]] };

/** What the server's clock says: a Thursday, 3 in the afternoon in New York (at 21:00 in Paris). */
let now = Date.parse('2027-05-20T19:00:00Z');
const app = createApp({
  port: 0,
  dbPath: join(mkdtempSync(join(tmpdir(), 'paperirl-periods-')), 'periods.db'),
  gridLevel: 21,
  maxAccuracyMeters: 150,
  relaxedAccuracyMeters: 5000,
  maxSpeedMps: 120,
  devLocationAllowed: false,
  nearbyRadius: 1024,
  hoodProvider: null,
  placeProvider: fakePlaces,
  shapeProvider: async () => square,
  placeWaitMs: 300,
  now: () => now,
});
let url = '';
let token = '';

/** When Ann drew each of her pixels, as the clock in New York had it. */
const DRAWN = [
  '2027-05-20T18:30:00Z', // today, at 14:30
  '2027-05-20T04:10:00Z', // today, at 0:10
  '2027-05-20T03:50:00Z', // yesterday, at 23:50 (within the past 24 hours)
  '2027-05-17T04:10:00Z', // on Monday, at 0:10
  '2027-05-17T03:50:00Z', // on Sunday, at 23:50 (within the past 7 days)
  '2027-05-01T04:10:00Z', // on May 1, at 0:10
  '2027-04-30T12:00:00Z', // on April 30 (within the past 30 days)
  '2027-01-01T05:10:00Z', // on January 1, at 0:10
  '2027-01-01T04:50:00Z', // on December 31, at 23:50 (within the past 365 days)
];

before(async () => {
  url = `http://localhost:${await app.listen()}`;
  const r = await fetch(`${url}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'Ann', password: 'secret123' }),
  });
  token = ((await r.json()) as { token: string }).token;
  const ann = app.store.playerByName('Ann')!;
  app.store.paintCells(DRAWN.map((_, i) => ({ x: home.x + i, y: home.y })), ann.team, ann.id);
  DRAWN.forEach((at, i) => assert.ok(app.store.backdate(home.x + i, home.y, Date.parse(at))));
  await get('/api/leaderboard?scope=city&period=all&' + here); // (looks up where that is)
});
after(() => app.close());

const here = `x=${home.x}&y=${home.y}`;
const get = async <T = Leaderboard>(path: string): Promise<T> => {
  const r = await fetch(url + path, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json() as Promise<T>;
};
/** How many pixels Ann has on a board in each time frame, and her team on the map. */
const counts = async (path: string, zone?: string) => {
  const out: number[] = [];
  for (const period of PERIODS) {
    const board = await get(`/api/leaderboard?${path}&period=${period}${zone ? `&zone=${encodeURIComponent(zone)}` : ''}`);
    out.push(board.you!.value);
  }
  return out;
};

test('every leaderboard counts since midnight, Monday, the 1st and January 1, where the player is', async () => {
  for (const scope of ['world', 'friends', `country&${here}`, `city&${here}`, `hood&${here}`, 'country&area=fr']) {
    assert.deepEqual(await counts(`scope=${scope}`, NY), [2, 4, 6, 8, 9], scope);
  }
  // In Paris, the 20th began at 22:00 UTC on the 19th: the pixel from 23:50 in New York is today's there.
  assert.deepEqual(await counts('scope=world', 'Europe/Paris'), [3, 5, 6, 9, 9]);
  assert.deepEqual(await counts('scope=world', 'Moon/Base'), await counts('scope=world', 'UTC'), 'a made-up time zone');
});

test('the areas on the map go by the same time frames', async () => {
  const team = app.store.playerByName('Ann')!.team;
  const city = (await get(`/api/leaderboard?scope=city&${here}`)).area!.id!;
  for (const [scope, id] of [['city', city], ['country', 'fr']]) {
    const got: number[] = [];
    for (const period of PERIODS) {
      const map = await get<AreaMap>(`/api/areas?scope=${scope}&period=${period}&zone=${NY}&w=2.1&s=48.7&e=2.5&n=49`);
      got.push(map.scores[id][team]);
    }
    assert.deepEqual(got, [2, 4, 6, 8, 9], scope);
  }
});

test('an app from before that says no time zone: it gets the past day, week, 30 days and year, as it calls them', async () => {
  for (const scope of ['world', 'friends', `city&${here}`, `hood&${here}`]) {
    assert.deepEqual(await counts(`scope=${scope}`), [3, 5, 7, 9, 9], scope);
  }
});

test('at midnight the day starts over, at once', async () => {
  now = Date.parse('2027-05-21T03:59:59Z');
  assert.equal((await counts('scope=world', NY))[0], 2);
  now += 1000;
  assert.deepEqual(await counts('scope=world', NY), [0, 4, 6, 8, 9]);
  now += 3 * 24 * HOUR; // Monday
  assert.deepEqual(await counts('scope=world', NY), [0, 0, 6, 8, 9]);
});
