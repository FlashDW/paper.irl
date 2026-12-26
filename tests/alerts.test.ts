import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer, type Http2Server, type IncomingHttpHeaders, type ServerHttp2Session, type ServerHttp2Stream } from 'node:http2';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { LandAlerts, StreakAlerts } from '../server/alerts.js';
import { APP_BUNDLE_ID, readAppleKey } from '../server/apple.js';
import { createApp } from '../server/app.js';
import { Store } from '../server/db.js';
import { dayBySun, knownZone, timeIn } from '../server/zones.js';
import { ApplePush, type PushNote, type PushResult } from '../server/push.js';
import { takenText } from '../shared/alerts.js';
import { gridToLngLat, type Cell } from '../shared/grid.js';
import type { ServerConfig, Team } from '../shared/protocol.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-alerts-'));
const MIN = 60_000, HOUR = 60 * MIN;
const phone = (n: number) => String(n).padStart(64, 'a');
const row = (y: number, n: number, x = 1000): Cell[] => Array.from({ length: n }, (_, i) => ({ x: x + i, y }));

test('the wording: who took how much, the most first', () => {
  assert.equal(takenText({ red: 312 }), 'Red took 312 of your pixels');
  assert.equal(takenText({ red: 10, blue: 1200 }), 'Blue and Red took 1,210 of your pixels');
  assert.equal(takenText({ red: 3, blue: 2, yellow: 5 }), 'Yellow, Red and Blue took 10 of your pixels');
});

// ---------- when they are sent ----------
/** A store with a clock, two players and a stand-in for Apple. */
function setup(name: string) {
  const store = new Store(join(dir, `${name}.db`), 21);
  const alice = store.createPlayer('Alice', null), bob = store.createPlayer('Bob', null), cleo = store.createPlayer('Cleo', null);
  for (const [p, team] of [[alice, 'green'], [bob, 'red'], [cleo, 'blue']] as const) store.setTeam(p.id, team);
  const sent: { device: string; note: PushNote }[] = [];
  const s = {
    store, alice, bob, cleo, sent,
    now: Date.UTC(2027, 0, 5, 15, 0), // 10 in the morning in New York, midnight in Tokyo
    says: (_device: string): PushResult => 'sent',
    alerts: null as unknown as LandAlerts,
    take(cells: Cell[], team: Team, id: number) {
      s.alerts.taken(store.paintCells(cells, team, id), team, id);
    },
    /** What was sent after this much more time. */
    async later(ms: number) {
      s.now += ms;
      const before = sent.length;
      await s.alerts.tick();
      return sent.slice(before).map((x) => x.note.title);
    },
  };
  s.alerts = new LandAlerts(store, { ready: true, send: async (device, note) => (sent.push({ device, note }), s.says(device)) }, {}, () => s.now);
  store.addPushDevice(alice.token, phone(1), alice.id, 'America/New_York');
  return s;
}

test('losses are told once, together, when the other team has been quiet for a bit', async () => {
  const s = setup('quiet');
  s.take(row(1, 60), 'green', s.alice.id);
  s.take(row(1, 9), 'red', s.bob.id);
  assert.deepEqual(await s.later(HOUR), [], '9 pixels are not worth it');
  s.take(row(1, 3, 1009), 'red', s.bob.id);
  assert.deepEqual(await s.later(2 * MIN), [], 'more may come');
  s.take(row(1, 20, 1030), 'red', s.bob.id);
  assert.deepEqual(await s.later(4 * MIN), []);
  assert.deepEqual(await s.later(2 * MIN), ['Red took 32 of your pixels']);
  assert.equal(s.sent[0].device, phone(1));
  assert.equal(s.sent[0].note.kind, 'land');
  assert.deepEqual(s.store.lastAlert(s.alice.id), { at: s.now, taken: { red: 32 }, x: 1040, y: 1 }, 'the middle of the biggest piece');
  assert.deepEqual(await s.later(MIN), [], 'only once');

  // At most every few hours; what is taken meanwhile is told then, by team.
  s.take(row(1, 11, 1012), 'blue', s.cleo.id);
  s.take(row(1, 12, 1023), 'red', s.bob.id);
  assert.deepEqual(await s.later(HOUR), []);
  assert.deepEqual(await s.later(2 * HOUR), ['Blue and Red took 18 of your pixels']);
  // Taking from the takers is theirs to hear about, and they have no alerts on.
  s.take(row(1, 60), 'green', s.alice.id);
  assert.deepEqual(await s.later(4 * HOUR), []);
  assert.deepEqual(s.store.playersWithLosses(), []);
  s.store.close();
});

test('someone taking land for a long time is told about after half an hour', async () => {
  const s = setup('long');
  s.take(row(1, 200), 'green', s.alice.id);
  const told: string[] = [];
  for (let i = 0; i < 12; i++) {
    s.take(row(1, 4, 1000 + i * 4), 'red', s.bob.id);
    told.push(...(await s.later(3 * MIN)));
  }
  assert.deepEqual(told, ['Red took 40 of your pixels']);
  s.store.close();
});

test('none come at night, by the clock of the phone', async () => {
  const s = setup('night');
  s.store.addPushDevice(s.alice.token, phone(1), s.alice.id, 'Asia/Tokyo');
  s.take(row(1, 60), 'green', s.alice.id);
  s.take(row(1, 60), 'red', s.bob.id);
  assert.deepEqual(await s.later(HOUR), [], '1 at night');
  assert.deepEqual(await s.later(6 * HOUR + 59 * MIN), [], '7:59');
  assert.deepEqual(await s.later(MIN), ['Red took 60 of your pixels'], '8:00');
  s.take(row(2, 60), 'green', s.alice.id);
  s.take(row(2, 60), 'red', s.bob.id);
  assert.deepEqual(await s.later(14 * HOUR), [], '22:00');
  assert.equal(knownZone('Europe/Paris'), 'Europe/Paris');
  for (const odd of ['Moon/Base', '', null, 7, 'x'.repeat(65)]) assert.equal(knownZone(odd), 'UTC');
  s.store.close();
});

test("when Apple can't be reached, nothing is lost: the alert goes later, with what was taken since", async () => {
  const s = setup('later');
  s.take(row(1, 60), 'green', s.alice.id);
  s.take(row(1, 20), 'red', s.bob.id);
  s.says = () => 'later';
  assert.equal((await s.later(6 * MIN)).length, 1);
  assert.equal(s.store.lastAlert(s.alice.id), null, 'not told');
  s.says = () => 'sent';
  assert.deepEqual(await s.later(5 * MIN), [], 'not at once');
  s.take(row(1, 5, 1020), 'red', s.bob.id);
  assert.deepEqual(await s.later(6 * MIN), ['Red took 25 of your pixels']);
  assert.deepEqual([s.store.lastAlert(s.alice.id)!.x, s.store.lastAlert(s.alice.id)!.y], [1010, 1]);
  s.store.close();
});

test('a phone that is gone is forgotten, others still get theirs; logging out ends alerts', async () => {
  const s = setup('gone');
  const second = s.store.createSession(s.alice.id);
  s.store.addPushDevice(second, phone(2), s.alice.id, 'America/New_York');
  s.take(row(1, 60), 'green', s.alice.id);
  s.take(row(1, 20), 'red', s.bob.id);
  s.says = (d) => (d === phone(1) ? 'gone' : 'sent');
  assert.equal((await s.later(6 * MIN)).length, 2);
  assert.deepEqual(s.store.pushDevices(s.alice.id).map((d) => d.device), [phone(2)]);
  // The same phone with someone else logged in: alerts are theirs now.
  s.store.addPushDevice(s.cleo.token, phone(2), s.cleo.id, 'UTC');
  assert.equal(s.store.hasPushDevice(s.alice.id), false);
  assert.equal(s.store.pushDeviceOf(s.cleo.token), phone(2));
  s.store.addPushDevice(second, phone(3), s.alice.id, 'UTC');
  s.take(row(1, 30, 1020), 'red', s.bob.id);
  s.store.deleteSession(second);
  assert.equal(s.store.hasPushDevice(s.alice.id), false, 'logged out');
  assert.deepEqual(await s.later(4 * HOUR), []);
  assert.deepEqual(s.store.playersWithLosses(), []);
  // Deleting an account leaves nothing of them behind.
  s.store.addPushDevice(s.alice.token, phone(1), s.alice.id, 'UTC');
  s.take(row(1, 5, 1050), 'red', s.bob.id);
  assert.deepEqual(s.store.playersWithLosses(), [s.alice.id]);
  s.store.deletePlayer(s.alice.id);
  assert.deepEqual([s.store.playersWithLosses(), s.store.pushDevices(s.alice.id), s.store.lastAlert(s.alice.id)], [[], [], null]);
  s.store.close();
});

// ---------- talking to Apple ----------
const key = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const appleKey = readAppleKey('TEAM123456', 'KEY1234567', key.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string)!;
let apple: Http2Server;
let push: ApplePush;
const connections: ServerHttp2Session[] = [];
const got: { headers: IncomingHttpHeaders; body: any }[] = [];
let answer: (device: string) => { status: number; reason?: string } | 'hang up' = () => ({ status: 200 });
before(async () => {
  apple = createServer();
  apple.on('session', (s) => connections.push(s));
  apple.on('stream', (stream: ServerHttp2Stream, headers) => {
    let body = '';
    stream.on('error', () => {});
    stream.on('data', (d) => (body += d));
    stream.on('end', () => {
      got.push({ headers, body: JSON.parse(body) });
      const a = answer(String(headers[':path']).split('/').at(-1)!);
      if (a === 'hang up') return stream.session!.destroy();
      stream.respond({ ':status': a.status });
      stream.end(a.reason ? JSON.stringify({ reason: a.reason }) : '');
    });
  });
  await new Promise<void>((r) => apple.listen(0, r));
  push = new ApplePush(appleKey, APP_BUNDLE_ID, `http://localhost:${(apple.address() as AddressInfo).port}`);
});
after(() => {
  push.close();
  for (const c of connections) c.destroy();
  apple.close();
});
const note: PushNote = { title: 'Red took 312 of your pixels', body: 'Tap to see where.', kind: 'land' };

test('alerts go to Apple signed with the key, for this app', async () => {
  assert.equal(await push.send(phone(7), note), 'sent');
  const { headers, body } = got.at(-1)!;
  assert.equal(headers[':path'], `/3/device/${phone(7)}`);
  assert.equal(headers['apns-topic'], 'io.github.flashdw.paperirl');
  assert.equal(headers['apns-push-type'], 'alert');
  assert.equal(headers['apns-collapse-id'], 'land');
  assert.deepEqual(body, { aps: { alert: { title: note.title, body: note.body }, sound: 'default', 'thread-id': 'land' }, kind: 'land' });
  const [head, claims, signature] = String(headers.authorization).replace(/^bearer /, '').split('.');
  const read = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString());
  assert.deepEqual(read(head), { alg: 'ES256', kid: 'KEY1234567' });
  assert.equal(read(claims).iss, 'TEAM123456');
  assert.ok(Math.abs(read(claims).iat - Date.now() / 1000) < 60);
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: key.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  await push.send(phone(8), note);
  assert.equal(got.at(-1)!.headers.authorization, headers.authorization, 'the same proof again: Apple refuses new ones all the time');
  assert.equal(connections.length, 1, 'over the same connection');
});

test("what Apple's answers mean", async () => {
  for (const [a, means] of [
    [{ status: 410, reason: 'Unregistered' }, 'gone'],
    [{ status: 400, reason: 'BadDeviceToken' }, 'gone'],
    [{ status: 503, reason: 'ServiceUnavailable' }, 'later'],
    [{ status: 403, reason: 'InvalidProviderToken' }, 'later'],
  ] as const) {
    answer = () => a;
    assert.equal(await push.send(phone(1), note), means, a.reason);
  }
  // A connection that dropped: tried once more, on a new one.
  let calls = 0;
  answer = () => (calls++ ? { status: 200 } : 'hang up');
  assert.equal(await push.send(phone(1), note), 'sent');
  answer = () => 'hang up';
  assert.equal(await push.send(phone(1), note), 'later');
});

test('whether Apple takes the key is found out without bothering any phone', async () => {
  answer = () => ({ status: 403, reason: 'InvalidProviderToken' });
  assert.equal(await push.check(), 'InvalidProviderToken');
  assert.equal(push.ready, false);
  answer = (device) => (/^0+$/.test(device) ? { status: 400, reason: 'BadDeviceToken' } : { status: 500 });
  assert.equal(await push.check(), null);
  assert.equal(push.ready, true);
  const nobody = new ApplePush(appleKey, APP_BUNDLE_ID, 'http://localhost:1');
  assert.equal(await nobody.check(), '');
  assert.equal(nobody.ready, false);
});

// ---------- the whole way: a walk through someone's land ----------
test('walking through another player’s land alerts their iPhone, and the app is told where', async () => {
  answer = (device) => (/^0+$/.test(device) ? { status: 400, reason: 'BadDeviceToken' } : { status: 200 });
  let now = Date.UTC(2027, 0, 5, 15, 0);
  const app = createApp({
    port: 0, dbPath: join(dir, 'whole.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120,
    devLocationAllowed: true, localTools: false, nearbyRadius: 1024, hoodProvider: null, admins: ['Boss'], locationTesters: [],
    push, alertTimings: { quietMs: 1000, testMs: 0 }, now: () => now,
  });
  const url = `http://localhost:${await app.listen()}`;
  const ask = async (path: string, token?: string, body?: object) => {
    const r = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body && JSON.stringify(body),
    });
    return { status: r.status, body: (await r.json()) as any };
  };
  const sockets: Socket[] = [];
  try {
    push.ready = false;
    assert.equal(((await ask('/api/config')).body as ServerConfig).app.alerts, false);
    push.ready = true;
    assert.equal(((await ask('/api/config')).body as ServerConfig).app.alerts, true);
    const [ann, ben, boss] = await Promise.all(['Ann', 'Ben', 'Boss'].map(async (username) => (await ask('/api/register', undefined, { username, password: 'secret123' })).body.token as string));
    app.store.setTeam(app.store.playerByName('Ann')!.id, 'green');
    app.store.setTeam(app.store.playerByName('Ben')!.id, 'red');

    assert.equal((await ask('/api/alerts', undefined, { device: phone(1), zone: 'UTC' })).status, 401);
    assert.equal((await ask('/api/alerts', ann, { device: '../../x', zone: 'UTC' })).status, 400);
    assert.deepEqual(await ask('/api/alerts', ann, { device: phone(1).toUpperCase(), zone: 'America/New_York' }), { status: 200, body: { ok: true } });
    assert.deepEqual((await ask('/api/alerts/last', ann)).body, { alert: null });
    assert.equal((await ask('/api/alerts/last')).status, 401);

    /** Walks along a row of cells. */
    const walk = async (token: string, from: number, to: number) => {
      const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
      sockets.push(s);
      await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
      assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
      for (let x = from; x <= to; x += 5) {
        now += 5000;
        const [lng, lat] = gridToLngLat(x + 0.5, 700_000.5, 21);
        const r = await s.emitWithAck('location', { lat, lng, accuracy: 5, simulated: true });
        assert.equal(r.ok, true, JSON.stringify(r));
      }
      await s.emitWithAck('draw', { on: false });
    };
    await walk(ann, 600_000, 600_050);
    await walk(ben, 600_010, 600_030);
    const before = got.length;
    now += 2000;
    await app.sendAlerts();
    assert.deepEqual(got.slice(before).map((g) => [g.headers[':path'], g.body.aps.alert.title]), [[`/3/device/${phone(1)}`, 'Red took 21 of your pixels']]);
    assert.ok(!JSON.stringify(got.at(-1)).includes('700000'), 'the place is not sent through Apple');
    const { alert } = (await ask('/api/alerts/last', ann)).body;
    assert.deepEqual(alert.taken, { red: 21 });
    assert.equal(alert.y, 700_000);
    assert.ok(alert.x >= 600_010 && alert.x <= 600_030);
    assert.deepEqual((await ask('/api/alerts/last', ben)).body, { alert: null }, 'only told to Ann');

    // Trying them out: only for whoever looks after the game, on their own phone.
    assert.equal((await ask('/api/alerts/test', ann, {})).status, 403);
    assert.equal((await ask('/api/alerts/test', boss, {})).status, 400);
    await ask('/api/alerts', boss, { device: phone(3), zone: 'UTC' });
    assert.deepEqual(await ask('/api/alerts/test', boss, {}), { status: 200, body: { ok: true } });
    assert.equal(got.at(-1)!.body.kind, 'test');
    await ask('/api/alerts/off', ann, {});
    assert.equal(app.store.hasPushDevice(app.store.playerByName('Ann')!.id), false);

    // The privacy policy says so where alerts are on, and only there.
    const policy = async (from: string) => (await fetch(`${from}/privacy`)).text();
    assert.match(await policy(url), /Alerts, if you turn them on/);
    const without = createApp({ port: 0, dbPath: join(dir, 'without.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120, devLocationAllowed: false, localTools: false, nearbyRadius: 1024, hoodProvider: null });
    try {
      const other = `http://localhost:${await without.listen()}`;
      assert.doesNotMatch(await policy(other), /alert/i);
    } finally {
      await without.close();
    }
  } finally {
    for (const s of sockets) s.close();
    await app.close();
  }
});
