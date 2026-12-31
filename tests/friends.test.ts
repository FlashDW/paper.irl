import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { io as connect, type Socket } from 'socket.io-client';
import { FriendAlerts } from '../server/alerts.js';
import { createApp } from '../server/app.js';
import { Store } from '../server/db.js';
import type { PushNote, PushResult } from '../server/push.js';
import type { FriendAsked, Friends, FriendsChange, Leaderboard, Team } from '../shared/protocol.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-friends-'));
const app = createApp({
  port: 0, dbPath: join(dir, 'friends.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
  devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 0,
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
interface Someone { token: string; username: string; team: Team; id: number; key: string }
const signUp = async (username: string, friend?: string): Promise<Someone> => {
  const r = await request('/api/register', undefined, { username, password: 'secret123', friend });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = app.store.playerByName(username)!.id;
  return { ...r.body, id, key: app.store.playerKey(id) };
};
const ok = async <T>(path: string, who: Someone, body?: object) => {
  const r = await request(path, who.token, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as T;
};
const ask = async (who: Someone, whom: { username: string; key?: string }) =>
  (await ok<FriendAsked>('/api/friends', who, { username: whom.username, key: whom.key })).state;
const drop = (who: Someone, whom: Someone) => ok<Friends>('/api/friends/drop', who, { username: whom.username, key: whom.key });
const block = (who: Someone, whom: Someone, on: boolean) => ok<Friends>('/api/friends/block', who, { username: whom.username, key: whom.key, on });
/** Someone's lists, by name. */
const lists = async (who: Someone) => {
  const f = await ok<Friends>('/api/friends', who);
  const names = (l: Friends['friends']) => l.map((p) => p.username);
  return { friends: names(f.friends), asking: names(f.asking), asked: names(f.asked) };
};
const NONE = { friends: [], asking: [], asked: [] };
/** What an open app hears about friends. */
const online = async (who: Someone) => {
  const s = connect(url, { auth: { token: who.token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  const news: FriendsChange[] = [];
  s.on('friends', (n: FriendsChange) => news.push(n));
  await new Promise<void>((yes, no) => (s.on('connect', yes), s.on('connect_error', no)));
  /** All of it since the last time. */
  return async () => {
    await s.emitWithAck('draw', { on: false }); // (what was sent before is there once this is answered)
    return news.splice(0);
  };
};

test('one asks, the other says yes: both are friends, and both hear of it', async () => {
  const [ann, ben] = [await signUp('Ann'), await signUp('Ben')];
  const [a, b] = [await online(ann), await online(ben)];
  assert.deepEqual(await lists(ann), NONE);
  // (Typed in, as people do; without the key.)
  assert.equal(await ask(ann, { username: ' @ben ' }), 'asked');
  assert.deepEqual(await lists(ann), { ...NONE, asked: ['Ben'] });
  assert.deepEqual(await lists(ben), { ...NONE, asking: ['Ann'] });
  assert.deepEqual(await b(), [{ username: 'Ann', now: 'asks' }]);
  assert.deepEqual(await a(), [{ username: null }]);
  assert.equal(await ask(ann, ben), 'asked');
  assert.deepEqual(await b(), [], 'asking again is no news');
  assert.equal(await ask(ben, ann), 'friends');
  assert.deepEqual([await lists(ann), await lists(ben)], [{ ...NONE, friends: ['Ben'] }, { ...NONE, friends: ['Ann'] }]);
  assert.deepEqual(await a(), [{ username: 'Ben', now: 'friends' }]);
  assert.equal(await ask(ann, ben), 'friends', 'they are already');

  // Either can end it. The other's list changes, and nothing is said.
  await a(), await b();
  await drop(ann, ben);
  assert.deepEqual([await lists(ann), await lists(ben)], [NONE, NONE]);
  assert.deepEqual(await b(), [{ username: null }]);
  // A request can be taken back.
  await ask(ben, ann);
  await drop(ben, ann);
  assert.deepEqual([await lists(ann), await lists(ben)], [NONE, NONE]);
});

test('whoever is refused isn’t told, and doesn’t come back with it', async () => {
  const [cat, dan] = [await signUp('Cat'), await signUp('Dan')];
  const [c, d] = [await online(cat), await online(dan)];
  await ask(cat, dan);
  await c(), await d();
  await drop(dan, cat);
  assert.deepEqual(await lists(dan), NONE);
  assert.deepEqual(await lists(cat), { ...NONE, asked: ['Dan'] }, 'it looks as before');
  assert.deepEqual(await c(), []);
  assert.equal(await ask(cat, dan), 'asked');
  assert.deepEqual([(await lists(dan)).asking, (await d()).filter((n) => n.username)], [[], []]);
  // Dan changes his mind: she had asked, so that makes them friends.
  assert.equal(await ask(dan, cat), 'friends');
  assert.deepEqual((await lists(cat)).friends, ['Dan']);
});

test('someone who is blocked isn’t a friend, and can’t ask; they aren’t told either', async () => {
  const [eve, fay] = [await signUp('Eve'), await signUp('Fay')];
  await ask(eve, fay);
  await ask(fay, eve);
  const f = await online(fay);
  await block(fay, eve, true);
  assert.deepEqual([await lists(eve), await lists(fay)], [NONE, NONE]);
  await f();
  assert.equal(await ask(eve, fay), 'asked');
  assert.deepEqual(await lists(eve), { ...NONE, asked: ['Fay'] });
  assert.deepEqual([await lists(fay), await f()], [NONE, []]);
  // Taken back and sent again, it doesn't come either.
  await drop(eve, fay);
  assert.deepEqual(await lists(eve), NONE);
  await ask(eve, fay);
  assert.deepEqual(await lists(fay), NONE);
  // Unblocked: now it does.
  await block(fay, eve, false);
  assert.deepEqual((await lists(fay)).asking, ['Eve']);
  // Blocked with a request waiting: that's gone too. And asking someone you've blocked means you'd have them back.
  await block(fay, eve, true);
  assert.deepEqual(await lists(fay), NONE);
  assert.equal(await ask(fay, eve), 'asked');
  assert.deepEqual((await lists(eve)).asking, ['Fay']);
  // Both blocking each other, one's unblocking leaves the other's.
  await block(eve, fay, true);
  await block(fay, eve, true);
  await block(eve, fay, false);
  await ask(eve, fay);
  assert.deepEqual(await lists(fay), NONE);
});

test('requests are checked, and only you see your lists', async () => {
  const gus = await signUp('Gus');
  assert.deepEqual([(await request('/api/friends')).status, (await request('/api/friends', undefined, { username: 'Gus' })).status], [401, 401]);
  for (const path of ['/api/friends/drop', '/api/friends/block']) {
    assert.equal((await request(path, undefined, { username: 'Gus' })).status, 401);
    assert.equal((await request(path, gus.token, { username: 'nobody' })).status, 404);
    assert.equal((await request(path, gus.token, { username: 'Gus' })).status, 404);
  }
  const says = async (username: unknown) => (await request('/api/friends', gus.token, { username })).body.error;
  assert.equal(await says('gus'), 'That’s your own username.');
  assert.equal(await says(''), 'Enter your friend’s username.');
  assert.match(await says('nobody'), /^There’s no player called nobody\. Check the spelling\.$/);
  // Nothing of it is on their public profile.
  assert.deepEqual(Object.keys((await request('/api/players/Gus')).body).sort(), ['key', 'level', 'owned', 'rank', 'streakDays', 'team', 'username']);
  // By key, the player that was meant, whoever has the name by now.
  const hal = await signUp('Hal');
  app.store.rename(hal.id, 'Hally');
  const other = await signUp('Hal');
  await ask(gus, { username: 'Hal', key: hal.key });
  assert.deepEqual([(await lists(gus)).asked, await lists(other)], [['Hally'], NONE]);
});

test('the friends’ leaderboard has you and them, wherever they are, and nobody else', async () => {
  const [ida, jon, kai, lea] = [await signUp('Ida'), await signUp('Jon'), await signUp('Kai'), await signUp('Lea')];
  const draw = (who: Someone, y: number, n: number) => {
    app.store.paintCells(Array.from({ length: n }, (_, x) => ({ x: 5000 * y + x, y: 5000 * y })), who.team, who.id);
  };
  const board = (who: Someone, period = 'all') => ok<Leaderboard>(`/api/leaderboard?scope=friends&period=${period}`, who);
  const rows = (l: Leaderboard) => l.entries.map((e) => [e.username, e.value]);
  draw(ida, 1, 20);
  draw(jon, 20, 30);
  draw(lea, 40, 99);
  const alone = await board(ida);
  assert.deepEqual([rows(alone), alone.players, alone.you], [[['Ida', 20]], 1, { rank: 1, value: 20 }]);
  for (const friend of [jon, kai]) await ask(ida, friend), await ask(friend, ida);
  await ask(lea, ida); // (no answer)
  for (const period of ['all', 'day']) {
    const l = await board(ida, period);
    assert.deepEqual(rows(l), [['Jon', 30], ['Ida', 20], ['Kai', 0]], period);
    assert.deepEqual([l.scope, l.period, l.players, l.you, l.area], ['friends', period, 3, { rank: 2, value: 20 }, undefined]);
    assert.deepEqual([l.entries[0].team, l.entries[0].key, l.entries[0].level], [jon.team, jon.key, 1]);
  }
  assert.deepEqual(rows(await board(jon)), [['Jon', 30], ['Ida', 20]], 'Kai is no friend of his');
  // The lists have the most pixels first.
  assert.deepEqual((await lists(ida)).friends, ['Jon', 'Kai']);
  assert.equal((await request('/api/leaderboard?scope=friends')).status, 401);
});

test('whoever joins by an invitation is a friend from the start', async () => {
  const mia = await signUp('Mia');
  const ned = await signUp('Ned', 'Mia');
  assert.deepEqual([(await lists(mia)).friends, (await lists(ned)).friends], [['Ned'], ['Mia']]);
  const ora = await signUp('Ora');
  await ask(ora, mia);
  assert.equal((await request('/api/invites', ora.token, { friend: 'Mia' })).status, 200);
  assert.deepEqual(await lists(mia), { ...NONE, friends: ['Ned', 'Ora'] });
  // An account that goes takes them with it.
  assert.equal((await request('/api/account/delete', ned.token, { password: 'secret123' })).status, 200);
  assert.deepEqual((await lists(mia)).friends, ['Ora']);
});

test('playing before logging in: friends made meanwhile come along', async () => {
  const [pam, quin, rob, sue] = [await signUp('Pam'), await signUp('Quin'), await signUp('Rob'), await signUp('Sue')];
  const start = (await request('/api/start', undefined, {})).body;
  const id = app.store.playerByName(start.username)!.id;
  const guest: Someone = { ...start, id, key: app.store.playerKey(id) };
  await ask(guest, quin), await ask(quin, guest);
  await ask(rob, guest);
  await ask(guest, sue), await ask(sue, guest);
  await ask(pam, sue); // (Pam's own request to Sue, who is the guest's friend)
  await ask(guest, pam);
  assert.equal((await request('/api/login', undefined, { username: 'Pam', password: 'secret123', from: guest.token })).status, 200);
  assert.equal(app.store.playerById(id), undefined);
  assert.deepEqual(await lists(pam), { friends: ['Quin', 'Sue'], asking: ['Rob'], asked: [] });
  assert.deepEqual(await lists(sue), { ...NONE, friends: ['Pam'] });
});

test('a database from before starts with who joined by whose invitation, once; and earlier versions of the server still work with this one', () => {
  const file = join(dir, 'before.db');
  const store = new Store(file, 21);
  const [tom, una] = [store.createPlayer('Tom', null), store.createPlayer('Una', null)];
  const vic = store.createPlayer('Vic', null, tom);
  store.close();
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE friends');
  db.close();
  const again = new Store(file, 21);
  assert.deepEqual([again.friendsOf(tom.id).friends, again.friendsOf(vic.id).friends], [[vic.id], [tom.id]]);
  assert.deepEqual(again.friendsToTell(), [], 'which is no news');
  again.dropFriend(tom.id, vic.id);
  again.askFriend(una.id, tom.id);
  again.close();
  const later = new Store(file, 21);
  assert.deepEqual(later.friendsOf(tom.id), { friends: [], asking: [una.id], asked: [] });
  later.close();
  // What 1.5's server does to delete a player, knowing nothing of friends.
  const old = new DatabaseSync(file);
  old.exec('PRAGMA foreign_keys = ON');
  for (const table of ['sessions', 'invites']) old.prepare(`DELETE FROM ${table} WHERE player_id = ?`).run(una.id);
  old.prepare('DELETE FROM players WHERE id = ?').run(una.id);
  old.close();
  const last = new Store(file, 21);
  assert.deepEqual(last.friendsOf(tom.id).asking, []);
  last.close();
});

test('notifications: of a request and of a yes, on phones that want them, and not at night', async () => {
  const store = new Store(join(dir, 'alerts.db'), 21);
  const [wes, xia, yan] = ['Wes', 'Xia', 'Yan'].map((n) => store.createPlayer(n, null));
  const HOUR = 3600_000;
  let now = Date.UTC(2027, 0, 5, 20, 0); // the afternoon in New York, 5 in the morning in Tokyo
  let says: PushResult = 'sent';
  const sent: { device: string; note: PushNote }[] = [];
  const alerts = new FriendAlerts(store, { ready: true, send: async (device, note) => (sent.push({ device, note }), says) }, {}, () => now);
  const told = async () => {
    await alerts.tick();
    return sent.splice(0).map(({ device, note }) => `${device[0]}: ${note.title}`);
  };
  const phone = (letter: string) => letter.repeat(64);
  store.addPushDevice(wes.token, phone('a'), wes.id, 'America/New_York', ['land', 'friend']);
  store.addPushDevice(xia.token, phone('b'), xia.id, 'Asia/Tokyo', ['friend'], 'es');
  store.addPushDevice(yan.token, phone('c'), yan.id, 'America/New_York', ['land']);

  store.askFriend(wes.id, xia.id, now);
  assert.deepEqual(await told(), [], 'Xia is asleep');
  now += 3 * HOUR;
  await alerts.tick();
  assert.deepEqual(sent.map((s) => s.note), [{ title: 'Wes quiere agregarte a sus amigos', body: 'Toca para responder.', kind: 'friend', replaces: `friend-${wes.id}`, keep: 86400 }]);
  sent.length = 0;
  assert.deepEqual(await told(), [], 'only once');
  // Apple can't be reached: again a little later.
  store.askFriend(xia.id, wes.id, now);
  says = 'later';
  assert.deepEqual(await told(), ['a: Xia accepted your friend request']);
  assert.deepEqual(await told(), []);
  says = 'sent';
  now += 10 * 60_000;
  assert.deepEqual(await told(), ['a: Xia accepted your friend request']);
  // Not for Yan, whose phone doesn't want them; nor later, once it does.
  store.askFriend(wes.id, yan.id, now);
  assert.deepEqual(await told(), []);
  store.addPushDevice(yan.token, phone('c'), yan.id, 'America/New_York', ['friend']);
  assert.deepEqual(await told(), []);
  // Taken back before it was told, or refused: nothing.
  now = Date.UTC(2027, 0, 6, 20, 0);
  store.askFriend(yan.id, xia.id, now);
  assert.deepEqual(await told(), []);
  store.dropFriend(yan.id, xia.id);
  now += 4 * HOUR;
  assert.deepEqual(await told(), []);
  store.dropFriend(yan.id, wes.id);
  assert.deepEqual(await told(), []);
  store.close();
});
