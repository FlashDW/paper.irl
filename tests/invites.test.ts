import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.js';
import { gridToLngLat, lngLatToCell } from '../shared/grid.js';
import { FRIEND_XP, INVITE_PIXELS, levelInfo, xpOf } from '../shared/levels.js';
import { TEAM_CODE, TEAMS, type FriendNews, type Invites, type PlayerStats, type Team } from '../shared/protocol.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-invites-'));
const app = createApp({
  port: 0, dbPath: join(dir, 'invites.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
  devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, admins: ['Boss'],
});
const url = `http://localhost:${await app.listen()}`;
const sockets: Socket[] = [];
after(async () => {
  for (const s of sockets) s.disconnect();
  await app.close();
});

const request = async (path: string, token?: string, body?: object) => {
  const headers = { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) };
  const r = await fetch(url + path, { headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  return { status: r.status, body: (await r.json()) as any };
};
const signUp = async (username: string, friend?: unknown) => {
  const r = await request('/api/register', undefined, { username, password: 'secret123', friend });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as { token: string; username: string; team: Team; friend?: string; friendTeam?: Team };
};
const me = async (token: string) => (await request('/api/me', token)).body as PlayerStats;
const invites = async (token: string) => (await request('/api/invites', token)).body as Invites;
/** A connected phone: what it hears about friends, and its own stats as they change. */
const online = async (token: string) => {
  const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  const news: FriendNews[] = [];
  const mine: PlayerStats[] = [];
  s.on('friend', (n: FriendNews) => news.push(n));
  s.on('me', (m: PlayerStats) => mine.push(m));
  await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
  return { s, news, mine };
};
const home = lngLatToCell(-72, 40, 21);
/** Draws straight lines from corner to corner, `row` × 40 pixels down from home. */
const lines = async (s: Socket, row: number, corners: number[][]) => {
  assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
  let [x, y] = corners[0];
  for (const [cx, cy] of corners) {
    do {
      x += Math.sign(cx - x);
      y += Math.sign(cy - y);
      const [lng, lat] = gridToLngLat(home.x + x + 0.5, home.y + row * 40 + y + 0.5, 21);
      assert.equal((await s.emitWithAck('location', { lat, lng, accuracy: 5 })).ok, true);
    } while (x !== cx || y !== cy);
  }
  await s.emitWithAck('draw', { on: false });
};
/** Draws around a square of `side` pixels: its inside fills in. */
const square = (s: Socket, row: number, side: number) =>
  lines(s, row, [[0, 0], [side - 1, 0], [side - 1, side - 1], [0, side - 1], [0, 0]]);

test('a friend who says who invited them joins their team, however many are on it', async () => {
  const wren = await signUp('Wren');
  assert.equal(wren.friend, undefined);
  assert.deepEqual(await invites(wren.token), { team: wren.team, by: null, friends: [], canJoin: true });
  const phone = await online(wren.token);
  for (const [i, typed] of ['Wren', 'wren', ' @WREN '].entries()) {
    const r = await signUp(`friend${i}`, typed);
    assert.deepEqual([r.team, r.friend, r.friendTeam], [wren.team, 'Wren', wren.team], typed);
  }
  assert.deepEqual(phone.news, [0, 1, 2].map((i) => ({ username: `friend${i}`, counted: false })), 'told as they join');
  assert.deepEqual((await invites(wren.token)).friends, [2, 1, 0].map((i) => ({ username: `friend${i}`, team: wren.team, counted: false })));
  // Everyone else still joins the smallest team.
  assert.notEqual((await signUp('stranger')).team, wren.team);
  assert.notEqual((await signUp('stranger2', '')).team, wren.team);
  assert.notEqual((await signUp('stranger3', null)).team, wren.team);
});

test('a friend can pick another team instead: the smallest of the other three', async () => {
  const nova = await signUp('Nova');
  const phone = await online(nova.token);
  // On which team that friend is, to pick: also from an old way of writing the name.
  const inviter = async (friend: string, token?: string) => request(`/api/inviter?friend=${encodeURIComponent(friend)}`, token);
  assert.deepEqual((await inviter(' @nova ')).body, { username: 'Nova', team: nova.team });
  assert.match((await inviter('nobody')).body.error, /no player called nobody/);
  assert.equal((await inviter('')).status, 400);

  // The smallest of the others, even with fewer still on that friend's own.
  const others = TEAMS.filter((t) => t !== nova.team);
  const smallest = others[1];
  for (const t of others) for (let i = 0; i < (t === smallest ? 10 : 20); i++) app.store.setTeam(app.store.createPlayer(`${t}_${i}`, null).id, t);
  assert.equal(app.store.smallestTeam(), nova.team);
  const rival = (await request('/api/start', undefined, { friend: 'nova', apart: true })).body;
  assert.deepEqual([rival.team, rival.friend, rival.friendTeam], [smallest, 'Nova', nova.team]);
  // (A version from before 1.6 would say that they joined Nova's team: it hears no name it knows.)
  assert.deepEqual(phone.news, [{ username: null, counted: false, apart: { username: rival.username, team: smallest } }]);
  assert.deepEqual((await invites(nova.token)).friends, [{ username: rival.username, team: smallest, counted: false }]);
  assert.deepEqual(await invites(rival.token), { team: smallest, by: { username: 'Nova', team: nova.team, counted: false }, friends: [], canJoin: false });
  // With a username and password too.
  const kit = (await request('/api/register', undefined, { username: 'Kit', password: 'secret123', friend: 'Nova', apart: true })).body;
  assert.ok(others.includes(kit.team));
  assert.deepEqual([kit.friend, kit.friendTeam], ['Nova', nova.team]);
  // Without anyone who invited them, it says nothing.
  assert.equal((await request('/api/start', undefined, { apart: true })).body.friend, undefined);

  // Both get the XP all the same.
  const r = await online(rival.token);
  await square(r.s, 14, 12);
  assert.deepEqual([(await me(rival.token)).progress!.friends, (await me(nova.token)).progress!.friends], [1, 1]);
  assert.deepEqual(phone.news.at(-1), { username: rival.username, counted: true });
  assert.equal(app.store.teamReader()(home.x + 5, home.y + 14 * 40 + 5), TEAM_CODE[smallest], 'in the color of the team they play for');

  // Saying it only after signing up: on another team already, that is the one they stay on…
  const late = await signUp('late');
  const id = app.store.playerByName('late')!.id;
  app.store.setTeam(id, others[2]);
  assert.deepEqual((await inviter('Nova', late.token)).body, { username: 'Nova', team: nova.team });
  const stays = await request('/api/invites', late.token, { friend: 'Nova', apart: true });
  assert.deepEqual([stays.body.team, stays.body.by], [others[2], { username: 'Nova', team: nova.team, counted: false }]);
  assert.match((await inviter('Nova', late.token)).body.error, /before you’ve drawn anything/, 'once is all');
  assert.match((await inviter('Nova', nova.token)).body.error, /your own/);
  // …and on that friend's team by chance, they move, with the connection they have open.
  const same = await signUp('same');
  app.store.setTeam(app.store.playerByName('same')!.id, nova.team);
  const s = await online(same.token);
  const moved = (await request('/api/invites', same.token, { friend: 'Nova', apart: true })).body as Invites;
  assert.ok(others.includes(moved.team));
  assert.equal((await me(same.token)).team, moved.team);
  await square(s.s, 15, 3);
  assert.equal(app.store.teamReader()(home.x + 1, home.y + 15 * 40 + 1), TEAM_CODE[moved.team]);
});

test('a name nobody has: said so, and no account is made', async () => {
  for (const typed of ['nobody', 'x', '<b>', 'n'.repeat(500)]) {
    const r = await request('/api/register', undefined, { username: 'typo', password: 'secret123', friend: typed });
    assert.equal(r.status, 400);
    assert.equal(r.body.field, 'friend');
    assert.match(r.body.error, /^There’s no player called .{1,20}\. Check the spelling\.$/);
  }
  assert.equal((await signUp('typo')).username, 'typo');
});

test('once the friend has drawn enough, both get the XP, a single time', async () => {
  const ann = await signUp('Ann');
  const ben = await signUp('Ben', 'Ann');
  const [a, b] = [await online(ann.token), await online(ben.token)];
  await square(b.s, 1, 9); // 81 pixels: not quite
  assert.ok(81 < INVITE_PIXELS);
  assert.deepEqual([(await me(ben.token)).progress!.friends, (await me(ann.token)).progress!.friends], [0, 0]);
  assert.deepEqual(await invites(ben.token), { team: ann.team, by: { username: 'Ann', team: ann.team, counted: false }, friends: [], canJoin: false });
  await square(b.s, 2, 5);
  const [annNow, benNow] = [await me(ann.token), await me(ben.token)];
  assert.equal(benNow.progress!.painted, 106);
  assert.deepEqual([benNow.progress!.friends, annNow.progress!.friends], [1, 1]);
  assert.equal(xpOf(annNow.progress!), FRIEND_XP, 'Ann has drawn nothing: this is all of it');
  assert.equal(annNow.level, levelInfo(annNow.progress!).level);
  assert.equal(annNow.level, 2);
  // Both hear about it, just before their own numbers change.
  assert.deepEqual(a.news, [{ username: 'Ben', counted: true }]);
  assert.deepEqual(b.news, [{ username: 'Ann', counted: true }]);
  assert.equal(a.mine.at(-1)!.progress!.friends, 1);
  await square(b.s, 3, 12);
  assert.deepEqual([(await me(ben.token)).progress!.friends, (await me(ann.token)).progress!.friends], [1, 1]);
  assert.equal(a.news.length + b.news.length, 2);
  assert.deepEqual((await invites(ann.token)).friends, [{ username: 'Ben', team: ann.team, counted: true }]);
  assert.deepEqual((await invites(ben.token)).by, { username: 'Ann', team: ann.team, counted: true });
  // Someone nobody invited gets nothing for the same.
  const cat = await signUp('Cat');
  const c = await online(cat.token);
  await square(c.s, 4, 12);
  assert.equal((await me(cat.token)).progress!.friends, 0);
  assert.deepEqual(c.news, []);
});

test('it can still be said after signing up, until something is drawn', async () => {
  const dan = await signUp('Dan');
  let eve = await signUp('Eve');
  for (let i = 0; eve.team === dan.team; i++) eve = await signUp(`Eve${i}`);
  const join = (token: string | undefined, friend: unknown) => request('/api/invites', token, { friend });
  assert.equal((await join(undefined, 'Dan')).status, 401);
  assert.equal((await request('/api/invites')).status, 401);
  assert.equal((await join(eve.token, '')).status, 400);
  assert.match((await join(eve.token, 'nobody')).body.error, /no player called nobody/);
  assert.match((await join(eve.token, eve.username)).body.error, /your own/);

  // While connected, even with drawing on already: from here on they draw for Dan's team.
  const [d, e] = [await online(dan.token), await online(eve.token)];
  await e.s.emitWithAck('draw', { on: true });
  const joined = await join(eve.token, 'dan');
  assert.deepEqual([joined.status, joined.body], [200, { team: dan.team, by: { username: 'Dan', team: dan.team, counted: false }, friends: [], canJoin: false }]);
  assert.equal((await me(eve.token)).team, dan.team);
  await square(e.s, 5, 11);
  assert.equal(e.mine.at(-1)!.team, dan.team);
  assert.deepEqual(d.news, [{ username: eve.username, counted: false }, { username: eve.username, counted: true }]);
  const colors = app.store.teamReader();
  assert.equal(colors(home.x + 5, home.y + 5 * 40 + 5), TEAM_CODE[dan.team], 'the pixels are his team’s color');

  // Once is all, and not both ways round.
  const again = await join(eve.token, 'Dan');
  assert.deepEqual([again.status, again.body.error], [409, 'You can only join a friend’s team before you’ve drawn anything.']);
  assert.match((await join(dan.token, eve.username)).body.error, /joined by your invitation already/);
  const gus = await signUp('Gus');
  const g = await online(gus.token);
  await square(g.s, 6, 2);
  assert.equal((await invites(gus.token)).canJoin, false);
  assert.equal((await join(gus.token, 'Dan')).status, 409, 'has drawn');
  assert.equal((await me(gus.token)).team, gus.team);
});

test('when one of the two leaves the game, the other keeps what they have', async () => {
  const remove = async (token: string) => assert.equal((await request('/api/account/delete', token, { password: 'secret123' })).status, 200);
  const ida = await signUp('Ida');
  const [jon, kai] = [await signUp('Jon', 'Ida'), await signUp('Kai', 'Ida')];
  const j = await online(jon.token);
  await square(j.s, 7, 12);
  assert.equal((await me(ida.token)).progress!.friends, 1);
  await remove(jon.token);
  assert.equal((await me(ida.token)).progress!.friends, 1);
  assert.deepEqual((await invites(ida.token)).friends.map((f) => f.username), ['Kai']);
  await remove(ida.token);
  assert.deepEqual((await invites(kai.token)).by, { username: null, team: null, counted: false });
  const k = await online(kai.token);
  await square(k.s, 8, 12);
  assert.equal((await me(kai.token)).progress!.friends, 1, 'they did their part');
  assert.deepEqual(k.news, [{ username: null, counted: true }]);
  // A new player with the same name isn't that friend.
  await signUp('Ida');
  assert.deepEqual((await invites(kai.token)).by, { username: null, team: null, counted: true });
});

test('a big loop that fills in later counts too, and a renamed friend keeps the invitation', async () => {
  const boss = await signUp('Boss');
  const lea = await signUp('Lea');
  const max = await signUp('Max', 'Lea');
  const l = await online(lea.token);
  const m = await online(max.token);
  assert.equal((await request('/api/admin/rename', boss.token, { username: 'Lea', to: 'Leah' })).status, 200);
  assert.deepEqual((await invites(max.token)).by, { username: 'Leah', team: lea.team, counted: false });
  // Leah goes around a big square, all but one pixel of it; Max closes it. The inside is too much
  // to fill in at once.
  const end = 149;
  await lines(l.s, 9, [[0, 4], [0, 0], [end, 0], [end, end], [0, end], [0, 6]]);
  const filled = new Promise<{ filled: number }>((ok) => m.s.once('loopFilled', ok));
  await lines(m.s, 9, [[0, 5]]);
  assert.equal((await filled).filled, (end - 1) ** 2);
  const max2 = (await me(max.token)).progress!;
  assert.deepEqual([max2.painted, max2.friends], [(end - 1) ** 2 + 1, 1]);
  assert.deepEqual([l.news, m.news], [[{ username: 'Max', counted: true }], [{ username: 'Leah', counted: true }]]);
});
