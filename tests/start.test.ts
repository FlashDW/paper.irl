import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { Store } from '../server/db.js';
import { isMadeUp, madeUpName, nameProblem } from '../server/names.js';
import { OPENED } from '../server/ownerMail.js';
import type { Jwk } from '../server/oauth.js';
import { CHUNK_SIZE, gridToLngLat, lngLatToCell } from '../shared/grid.js';
import { isUnsaved, TEAM_CODE, type Account, type ChunkRuns, type PlayerStats, type Team } from '../shared/protocol.js';

// Playing without signing up, and keeping what you drew: by signing in later, to a new account or one
// you had already.
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...(google.publicKey as KeyObject).export({ format: 'jwk' }), kid: 'g1', alg: 'RS256', use: 'sig' } as Jwk;
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** What Google's sign-in window gives for one of its accounts. */
const gToken = (sub: string, email?: string) => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://accounts.google.com', aud: 'g-client', sub, iat: now, exp: now + 3600, ...(email && { email, email_verified: true }) };
  const body = `${b64({ alg: 'RS256', kid: 'g1' })}.${b64(claims)}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), google.privateKey).toString('base64url')}`;
};

const dir = mkdtempSync(join(tmpdir(), 'paperirl-start-'));
const app = createApp({
  port: 0, dbPath: join(dir, 'start.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
  devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 0,
  googleClientId: 'g-client', fetchSignInKeys: async () => ({ keys: [jwk] }), clientIpHeader: 'x-real-ip',
});
const { store } = app;
const url = `http://localhost:${await app.listen()}`;
const sockets: Socket[] = [];
after(async () => {
  for (const s of sockets) s.disconnect();
  await app.close();
});

let visitors = 0;
const request = async (path: string, token?: string, body?: object, ip = `203.0.113.${visitors++ % 250}`) => {
  const headers = { 'x-real-ip': ip, ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) };
  const r = await fetch(url + path, { headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  return { status: r.status, body: (await r.json()) as any };
};
type Phone = { token: string; username: string; team: Team; friend?: string };
/** Someone starts playing without signing up (on a team, for the test). */
const start = async (team?: Team): Promise<Phone> => {
  const r = await request('/api/start', undefined, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  if (!team) return r.body;
  store.setTeam(store.playerByName(r.body.username)!.id, team);
  return { ...r.body, team };
};
const signUp = async (username: string, team: Team): Promise<Phone> => {
  const r = await request('/api/register', undefined, { username, password: 'secret123' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  store.setTeam(store.playerByName(username)!.id, team);
  return { ...r.body, team };
};
const me = async (token: string) => {
  const r = await request('/api/me', token);
  return r.status === 200 ? (r.body as PlayerStats & { account: Account }) : r.status;
};
const mine = async (token: string) => (await me(token)) as PlayerStats & { account: Account };
const online = async (token?: string) => {
  const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
  return s;
};
const home = lngLatToCell(-72, 40, 21);
/** Goes from corner to corner in straight lines, `row` × 400 pixels down from home. */
const go = async (s: Socket, row: number, corners: [number, number][]) => {
  assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
  for (const [x, y] of corners) {
    const [lng, lat] = gridToLngLat(home.x + x + 0.5, home.y + row * 400 + y + 0.5, 21);
    const r = await s.emitWithAck('location', { lat, lng, accuracy: 5 });
    assert.equal(r.ok, true, JSON.stringify(r));
  }
  await s.emitWithAck('draw', { on: false });
};
const at = (row: number, x: number, y: number) => {
  const code = store.teamReader()(home.x + x, home.y + row * 400 + y);
  return (Object.keys(TEAM_CODE) as Team[]).find((t) => TEAM_CODE[t] === code) ?? null;
};
const until = async (what: string, done: () => boolean) => {
  for (let i = 0; !done(); i++) {
    assert.ok(i < 500, `still waiting: ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

test('made-up names: any of them can be a username, in either language', () => {
  const taken = new Set<string>();
  // (The words alone are all fine together. With a number, one can read as something else: nazis is tenaz15.)
  const free = (n: string) => !taken.has(n) && (!/\d/.test(n) || !nameProblem(n));
  for (let i = 0; i < 3000; i++) {
    for (const lang of ['en', 'es'] as const) {
      const name = madeUpName(lang, free);
      assert.ok(!taken.has(name) && /^[a-z]+_[a-z]+\d{0,3}$/.test(name) && name.length <= 20 && !nameProblem(name) && isMadeUp(name), name);
      taken.add(name);
    }
  }
  assert.match(madeUpName('en', (n) => /\d/.test(n)), /^[a-z]+_[a-z]+\d+$/, 'with a number, once the plain ones are taken');
  assert.match(madeUpName('en', (n) => n.startsWith('player')), /^player\d+$/);
  for (const name of ['maya.k', 'brave', 'brave_otter1234', 'Brave_otter', 'otter_brave']) assert.equal(isMadeUp(name), false, name);
});

test('one tap starts the game: a team, a made-up name, and a login only that phone has', async () => {
  const otter = await start();
  assert.ok(isMadeUp(otter.username), otter.username);
  const stats = await mine(otter.token);
  assert.deepEqual([stats.username, stats.team, stats.owned], [otter.username, otter.team, 0]);
  assert.deepEqual(stats.account, { hasPassword: false, email: null, pendingEmail: null, logins: [] });
  assert.ok(isUnsaved(stats.account) && store.unsaved(store.playerByName(otter.username)!.id));
  // They can draw at once.
  const s = await online(otter.token);
  await go(s, 0, [[0, 0], [5, 0]]);
  assert.equal(((await mine(otter.token)).progress!).painted, 6);
  assert.equal(at(0, 3, 0), otter.team);

  // In Spanish, and invited by a friend: on that friend's team.
  const amigo = await request('/api/start?lang=es', undefined, { friend: ` @${otter.username.toUpperCase()} ` });
  assert.deepEqual([amigo.body.team, amigo.body.friend], [otter.team, otter.username]);
  assert.ok(isMadeUp(amigo.body.username) && nameProblem(amigo.body.username) === null, amigo.body.username);
  const players = store.playerCount();
  const nobody = await request('/api/start?lang=es', undefined, { friend: 'nobody.here' });
  assert.deepEqual([nobody.status, nobody.body.field], [400, 'friend']);
  assert.match(nobody.body.error, /nobody\.here/);
  assert.equal(store.playerCount(), players, 'no account made');
});

test('only so many accounts an hour from one place, like signing up', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await request('/api/start', undefined, {}, '198.51.100.7')).status, 200);
  const more = await request('/api/start', undefined, {}, '198.51.100.7');
  assert.equal(more.status, 429);
  assert.match(more.body.error, /Try again in \d+ min/);
  assert.equal((await request('/api/start', undefined, {}, '198.51.100.8')).status, 200);
});

test('signing in keeps the account: with Google, or with a name and a password', async () => {
  const otter = await start();
  const linked = await request('/api/signin/google/link', otter.token, { token: gToken('g-new', 'new@example.com') });
  assert.equal(linked.status, 200, JSON.stringify(linked.body));
  assert.deepEqual(linked.body.account, { hasPassword: false, email: 'new@example.com', pendingEmail: null, logins: ['google'] });
  assert.equal(isUnsaved(linked.body.account), false);
  assert.equal((await request('/api/account/username', otter.token, { username: 'Olive' })).status, 200);
  const elsewhere = await request('/api/signin/google', undefined, { token: gToken('g-new') });
  assert.equal(elsewhere.body.username, 'Olive');

  const heron = await start();
  assert.equal((await request('/api/account/username', heron.token, { username: 'Harriet' })).status, 200);
  assert.equal((await request('/api/password', heron.token, { password: 'secret123' })).status, 200);
  assert.equal(isUnsaved((await mine(heron.token)).account), false);
  for (const username of ['harriet', heron.username]) {
    assert.equal((await request('/api/login', undefined, { username, password: 'secret123' })).body.username, 'Harriet', username);
  }
});

test('a Google account with a player already: it says whose, and signing in brings the drawing along', async () => {
  const maya = await signUp('maya', 'red');
  assert.equal((await request('/api/signin/google/link', maya.token, { token: gToken('g-maya', 'maya@example.com') })).status, 200);
  const mayaPhone = await online(maya.token);
  await go(mayaPhone, 1, [[0, 0], [9, 0]]);

  const otter = await start('green');
  const phone = await online(otter.token);
  await go(phone, 1, [[0, 5], [20, 5]]); // 21 pixels
  await go(phone, 1, [[3, 5], [3, 0]]); // 5 more, the last one Maya's
  assert.deepEqual([(await mine(otter.token)).owned, (await mine(maya.token)).owned], [26, 9]);

  const refused = await request('/api/signin/google/link', otter.token, { token: gToken('g-maya') });
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body.opens, { username: 'maya', team: 'red' });
  assert.match(refused.body.error, /already opens another Paper\.irl account/);
  assert.equal((await mine(otter.token)).owned, 26, 'nothing has changed');
  // The same for a new Google account with the email she has confirmed: it would open hers.
  assert.deepEqual((await request('/api/signin/google/link', otter.token, { token: gToken('g-other', 'maya@example.com') })).body.opens, { username: 'maya', team: 'red' });

  // Someone looking at the map there sees it change color.
  const visitor = await online();
  const seen: number[] = [];
  visitor.on('runs', (r: ChunkRuns) => seen.push(...r.runs.filter((_, i) => i % 3 === 2)));
  const [cx, cy] = [Math.floor(home.x / CHUNK_SIZE), Math.floor((home.y + 400) / CHUNK_SIZE)];
  visitor.emit('subscribe', { keys: [`${cx}:${cy}`, `${cx + 1}:${cy}`, `${cx}:${cy + 1}`] });
  await visitor.emitWithAck('location', {}); // (it has subscribed by the time this is answered)
  // So does the phone it was drawn on, before its connection as that account ends.
  const own: number[] = [];
  phone.on('runs', (r: ChunkRuns) => own.push(...r.runs.filter((_, i) => i % 3 === 2)));
  phone.emit('subscribe', { keys: [`${cx}:${cy}`, `${cx + 1}:${cy}`, `${cx}:${cy + 1}`] });
  await phone.emitWithAck('location', {});
  let gone = false;
  phone.on('disconnect', () => (gone = true));

  const before = await mine(maya.token);
  const signedIn = await request('/api/signin/google', undefined, { token: gToken('g-maya'), from: otter.token });
  assert.deepEqual([signedIn.status, signedIn.body.username, signedIn.body.team], [200, 'maya', 'red']);
  await until('its connection ends', () => gone);
  await until('the map hears of it', () => seen.length > 0);
  assert.deepEqual([...new Set(seen)], [TEAM_CODE.red]);
  assert.deepEqual([...new Set(own)], [TEAM_CODE.red], 'on their own phone too');
  assert.equal(await me(otter.token), 401);
  assert.equal(store.playerByName(otter.username), undefined);
  const after = await mine(signedIn.body.token);
  assert.equal(after.owned, 35, 'hers and what came along');
  assert.equal(after.progress!.painted, before.progress!.painted + 26);
  assert.ok(after.progress!.distance > before.progress!.distance);
  assert.equal(after.progress!.days, 1);
  for (const [x, y] of [[0, 5], [20, 5], [3, 0], [3, 3]]) assert.equal(at(1, x, y), 'red');
  const world = (await request('/api/leaderboard')).body;
  assert.equal(world.entries.find((e: { username: string }) => e.username === 'maya').value, 35);
  assert.equal(world.entries.some((e: { username: string }) => e.username === otter.username), false);
  // The time-lapse shows it in her color, and the week's board counts it when it was drawn.
  assert.equal(new Set(store.edits(home.x, home.y + 400, home.x + 30, home.y + 430, 1000).map((e) => e[2])).size, 1);
  assert.equal(store.boardRows(Date.now() - 3600_000).find((r) => r.username === 'maya')!.value, 35);
  // Asked again (the answer got lost, say), it just signs in.
  assert.equal((await request('/api/signin/google', undefined, { token: gToken('g-maya'), from: otter.token })).body.username, 'maya');
});

test('logging in with a password brings it along too, and only once the password is right', async () => {
  const theo = await signUp('theo', 'yellow');
  const fox = await start('yellow');
  await go(await online(fox.token), 2, [[0, 0], [7, 0]]);
  assert.equal((await request('/api/login', undefined, { username: 'theo', password: 'wrong-one', from: fox.token })).status, 401);
  assert.equal((await mine(fox.token)).owned, 8);
  const r = await request('/api/login', undefined, { username: 'theo', password: 'secret123', from: fox.token });
  assert.equal(r.body.username, 'theo');
  assert.equal((await mine(r.body.token)).owned, 8);
  assert.equal(await me(fox.token), 401);
  // An account someone can log in to isn't touched, nor is the same one.
  const nova = await signUp('nova', 'blue');
  for (const from of [nova.token, theo.token, 'nonsense', undefined]) {
    assert.equal((await request('/api/login', undefined, { username: 'theo', password: 'secret123', from })).status, 200);
  }
  assert.equal((await mine(nova.token)).username, 'nova');
  assert.equal((await mine(theo.token)).owned, 8);
});

test('in the other color, it closes loops with what that team had there', async () => {
  const ines = await signUp('ines', 'blue');
  await go(await online(ines.token), 3, [[0, 0], [10, 0], [10, 10], [0, 10]]); // open on the left
  const lynx = await start('red');
  await go(await online(lynx.token), 3, [[0, 10], [0, 0]]);
  assert.equal(at(3, 5, 5), null);
  const r = await request('/api/login', undefined, { username: 'ines', password: 'secret123', from: lynx.token });
  assert.equal(at(3, 5, 5), 'blue', 'filled in');
  const stats = await mine(r.body.token);
  assert.equal(stats.owned, 11 * 11);
  assert.equal(stats.progress!.loops, 1);
  assert.equal(stats.progress!.painted, 31 + 11 + 81);
});

test('a big loop that is still filling in goes on in the new color', async () => {
  const kofi = await signUp('kofi', 'green');
  const wolf = await start('red');
  const s = await online(wolf.token);
  const side = 160, step = 40;
  const corners: [number, number][] = [];
  for (let x = 0; x < side; x += step) corners.push([x, 0]);
  for (let y = 0; y < side; y += step) corners.push([side, y]);
  for (let x = side; x > 0; x -= step) corners.push([x, side]);
  for (let y = side; y >= 0; y -= step) corners.push([0, y]);
  await go(s, 4, corners);
  const r = await request('/api/login', undefined, { username: 'kofi', password: 'secret123', from: wolf.token });
  await until('it is filled in', () => at(4, side - 1, side - 1) !== null && store.statsById(store.playerByName('kofi')!.id).owned === (side + 1) ** 2);
  for (const [x, y] of [[1, 1], [80, 80], [159, 159], [0, 0]]) assert.equal(at(4, x, y), 'green', `${x}, ${y}`);
  assert.equal((await mine(r.body.token)).progress!.loops, 1);
  assert.equal(r.body.team, kofi.team);
});

test('what two accounts did is put together: counts, days, streaks, the week, friends and reports', () => {
  const s = new Store(join(dir, 'merge.db'), 21);
  const day = 20_800;
  const make = (name: string, team: Team, days: number[], painted: number) => {
    const p = s.createPlayer(name, null);
    s.setTeam(p.id, team);
    for (const d of days) s.recordProgress(p.id, {}, d);
    s.recordProgress(p.id, { painted, distance: painted * 10, captured: 3, loops: 2 });
    return { ...p, team };
  };
  const ann = make('ann', 'red', [day, day + 1, day + 5, day + 6], 500);
  const otter = make('brave_otter', 'blue', [day + 1, day + 7], 40);
  const friend = s.createPlayer('friend', null, otter);
  const [bo, cy] = [s.createPlayer('bo', null), s.createPlayer('cy', null)];
  s.recordProgress(friend.id, { painted: 100 }); // (otter's friend counts)
  s.startWeek([{ id: ann.id, ever: 450 }, { id: otter.id, ever: 30 }]);
  s.report(otter.id, bo.id, 'cheating', 'again');
  s.report(ann.id, bo.id, 'name', 'first');
  s.report(otter.id, cy.id, 'other', '');
  s.report(cy.id, otter.id, 'other', '');
  assert.deepEqual(s.mergePlayer(otter.id, ann), []);
  const p = s.progress(ann.id);
  assert.deepEqual([p.painted, p.distance, p.captured, p.loops, p.days, p.streak, p.friends], [540, 5400, 6, 4, 5, 3, 1]);
  assert.deepEqual(s.streak(ann.id), { days: 3, last: day + 7 });
  assert.equal(s.painted().find((x) => x.id === ann.id)!.n, 60, 'this week: 50 and 10');
  assert.deepEqual(s.inviteOf(friend.id), { inviter: ann.id, counted: true });
  assert.deepEqual(s.reports().map((r) => [r.player, r.reporter, r.note]).sort(), [['ann', 'bo', 'first'], ['ann', 'cy', ''], ['cy', 'ann', '']]);
  assert.equal(s.playerById(otter.id), undefined);

  // Days apart: the later streak stays, and the longest one is remembered.
  const eve = make('eve', 'red', [day + 20], 1);
  s.mergePlayer(make('calm_heron', 'red', [day, day + 1, day + 2], 1).id, eve);
  assert.deepEqual([s.streak(eve.id), s.progress(eve.id).streak, s.progress(eve.id).days], [{ days: 1, last: day + 20 }, 3, 4]);
  // Someone who had only signed up gets it all.
  const new1 = s.createPlayer('new1', null);
  s.mergePlayer(make('spry_wren', 'red', [day, day + 1], 7).id, new1);
  assert.deepEqual([s.streak(new1.id), s.progress(new1.id).painted, s.progress(new1.id).days], [{ days: 2, last: day + 1 }, 7, 2]);
  s.close();
});

test('phones it is opened on for the first time are only counted', async () => {
  assert.equal(store.state(OPENED), undefined);
  for (let i = 0; i < 3; i++) assert.deepEqual((await request('/api/opened', undefined, {})).body, { ok: true });
  assert.equal(store.state(OPENED), 3);
  for (let i = 0; i < 30; i++) await request('/api/opened', undefined, {}, '198.51.100.9');
  assert.equal(store.state(OPENED), 23, 'one place counts 20 times an hour at most');
});
