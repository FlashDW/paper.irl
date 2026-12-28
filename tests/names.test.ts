import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp, OWNER, type AppOptions } from '../server/app.js';
import { Store } from '../server/db.js';
import type { Mail } from '../server/mail.js';
import type { Leaderboard, PlayerStats, ReportedPlayer, Team } from '../shared/protocol.js';
import { isBlocked, withBlocked } from '../client/src/blocked.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-names-'));
const mails: Mail[] = [];
const opts: AppOptions = {
  port: 0, dbPath: join(dir, 'names.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
  devLocationAllowed: false, localTools: false, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 60_000,
  admins: ['Boss', 'Deputy'], locationTesters: ['Boss', 'Tess', 'Later'], publicUrl: 'https://paperirl.test',
  mailer: async (m) => void mails.push(m),
};
const app = createApp(opts);
const url = `http://localhost:${await app.listen()}`;
const sockets: Socket[] = [];
after(async () => {
  for (const s of sockets) s.disconnect();
  await app.close();
});

const request = async (path: string, token?: string, body?: object) => {
  const headers = { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) };
  const r = await fetch(url + path, { headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  const text = await r.text();
  return { status: r.status, text, body: (/^[[{]/.test(text) ? JSON.parse(text) : null) as any };
};
const register = (username: string, friend?: string) => request('/api/register', undefined, { username, password: 'secret123', friend });
const signUp = async (username: string) => {
  const r = await register(username);
  assert.equal(r.status, 200, r.text);
  return r.body.token as string;
};
const logIn = (username: string) => request('/api/login', undefined, { username, password: 'secret123' });
const change = (token: string, username: unknown) => request('/api/account/username', token, { username });
const me = async (token: string) => (await request('/api/me', token)).body as PlayerStats;
const about = async (token: string, username: string) => (await request(`/api/admin/players/${username}`, token)).body.player as ReportedPlayer;
const online = async (token: string) => {
  const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  const heard: PlayerStats[] = [];
  s.on('me', (m: PlayerStats) => heard.push(m));
  await new Promise<void>((ok, no) => (s.on('connect', ok), s.on('connect_error', no)));
  return { s, heard };
};
const until = async (done: () => boolean) => {
  for (let i = 0; !done(); i++) {
    assert.ok(i < 200, 'waited too long');
    await new Promise((r) => setTimeout(r, 20));
  }
};

test('a player can change their username, to one that nobody has', async () => {
  const wren = await signUp('Wren');
  await signUp('maya');
  const before = await me(wren);
  assert.equal(before.account!.nameLocked, undefined);

  // The same rules as for signing up.
  for (const [name, status, why] of [
    ['', 400, /3–20 letters/], ['ab', 400, /3–20 letters/], ['a'.repeat(21), 400, /3–20 letters/], ['two words', 400, /3–20 letters/],
    ['<b>wren</b>', 400, /3–20 letters/], [{ a: 1 }, 400, /3–20 letters/], ['fuckyou', 400, /./], ['maya', 409, /taken/], ['MAYA', 409, /taken/],
  ] as const) {
    const r = await change(wren, name);
    assert.equal(r.status, status, String(name));
    assert.match(r.body.error, why);
  }
  assert.equal((await request('/api/account/username', undefined, { username: 'wrenny' })).status, 401, 'only when logged in');
  assert.equal((await me(wren)).username, 'Wren', 'nothing changed');

  // Their other devices hear of it, and stay logged in.
  const phone = await online(wren);
  const other = (await logIn('Wren')).body.token as string;
  const r = await change(other, ' wrenny ');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.body.username, r.body.account], ['wrenny', before.account]);
  await until(() => phone.heard.at(-1)?.username === 'wrenny');
  const now = await me(wren);
  assert.deepEqual([now.username, now.team, now.key], ['wrenny', before.team, before.key], 'the same player otherwise');
  assert.equal((await request('/api/players/wrenny')).body.key, before.key);
  assert.equal((await request('/api/players/Wren')).status, 404, 'the old name leads nobody to the new one');
  // Other letters in upper case are fine too: it's still theirs.
  assert.equal((await change(wren, 'WrennY')).body.username, 'WrennY');
  assert.equal((await me(wren)).username, 'WrennY');
});

test('the leaderboards show the new name at once, and what they show of a player stays the same', async () => {
  const ivy = await signUp('ivy');
  const { s } = await online(ivy);
  assert.equal((await s.emitWithAck('draw', { on: true })).ok, true);
  assert.equal((await s.emitWithAck('location', { lat: 10, lng: 10, accuracy: 5 })).ok, true);
  const pushed: Leaderboard[] = [];
  s.on('leaderboard', (l: Leaderboard) => pushed.push(l));
  let name = 'ivy';
  for (const period of ['all', 'day']) {
    const board = async () => (await request(`/api/leaderboard?scope=world&period=${period}`, ivy)).body as Leaderboard;
    const was = await board();
    assert.equal(was.entries[0].username, name);
    assert.deepEqual(was.you, { rank: 1, value: 1 });
    name = `ivy-${period}`;
    assert.equal((await change(ivy, name)).status, 200);
    const now = await board();
    assert.deepEqual(now.entries[0], { ...was.entries[0], username: name });
    assert.deepEqual(now.you, was.you);
    await until(() => pushed.at(-1)?.entries[0].username === name);
  }
  // What keeps players apart is not their account's number, and nobody else has the same.
  const all = (await request('/api/leaderboard?scope=world&period=all')).body as Leaderboard;
  assert.equal(new Set(all.entries.map((e) => e.key)).size, all.entries.length);
  assert.ok(all.entries.every((e) => /^[\w-]{10}$/.test(e.key) && !('id' in e)));
});

test('nobody else can take a name someone had, and they can have it back', async () => {
  const lea = await signUp('Lea');
  const kai = await signUp('kai');
  assert.equal((await change(lea, 'leah')).status, 200);
  for (const name of ['Lea', 'lea', 'LEA']) {
    assert.deepEqual([(await register(name)).status, (await change(kai, name)).status], [409, 409], name);
  }
  assert.match((await register('lea')).body.error, /taken/);
  // Back again: now the other one is kept for them.
  assert.equal((await change(lea, 'lea')).status, 200);
  assert.equal((await change(kai, 'leah')).status, 409);
  assert.equal((await change(lea, 'Leah')).status, 200);
  assert.deepEqual(app.store.formerNames(app.store.playerByName('leah')!.id), ['lea']);
  // Deleting the account lets go of all its names.
  assert.equal((await request('/api/account/delete', lea, { password: 'secret123' })).status, 200);
  assert.equal((await change(kai, 'lea')).status, 200);
  await signUp('leah');
});

test('what was sent out under the old name still works', async () => {
  const theo = await signUp('Theo');
  const id = app.store.playerByName('theo')!.id;
  app.store.setEmail(id, 'theo@example.com');
  assert.equal((await change(theo, 'theo_r')).status, 200);
  // Logging in, and a forgotten password.
  assert.equal((await logIn('theo')).body.username, 'theo_r');
  mails.length = 0;
  assert.equal((await request('/api/password/forgot', undefined, { login: 'THEO' })).status, 200);
  await until(() => mails.length === 1);
  assert.equal(mails[0].to, 'theo@example.com');
  assert.match(mails[0].text, /theo_r/);
  // Invitations: the page has the name their friend knows, not the new one, and signing up with it works.
  const page = await request('/join/theo');
  assert.equal(page.status, 200);
  assert.match(page.text, /Theo/);
  assert.doesNotMatch(page.text, /theo_r/i);
  assert.match((await request('/join/theo_r')).text, /theo_r/);
  const friend = await register('newfriend', 'Theo');
  assert.deepEqual([friend.status, friend.body.friend, friend.body.team], [200, 'theo_r', (await me(theo)).team]);
  // Reports made from a list or profile that still shows it.
  assert.equal((await request('/api/report', friend.body.token, { username: 'theo', reason: 'other' })).status, 200);
  assert.equal((await request('/api/report', theo, { username: 'Theo', reason: 'other' })).status, 400, 'not about yourself');
});

test('a few changes a day', async () => {
  const pat = await signUp('pat0');
  assert.equal((await change(pat, 'pat0')).status, 200, 'the one they have: nothing to do');
  for (let i = 1; i <= 5; i++) assert.equal((await change(pat, `pat${i}`)).status, 200, `change ${i}`);
  const r = await change(pat, 'pat6');
  assert.equal(r.status, 429);
  assert.match(r.body.error, /5 times.*tomorrow/);
  assert.equal((await change(pat, 'maya')).status, 409, 'a taken one is still said to be');
  assert.equal((await me(pat)).username, 'pat5');
});

test('someone the owner gave a plain name can’t change it, until the owner lets them', async () => {
  const [boss, deputy] = [await signUp('Boss'), await signUp('Deputy')];
  const rude = await signUp('rude-one');
  const amy = await signUp('amy');
  assert.equal((await change(rude, 'ruder-one')).status, 200);
  assert.equal((await request('/api/report', amy, { username: 'ruder-one', reason: 'name' })).status, 200);
  const team: Team = (await me(rude)).team;
  const found = await about(boss, 'ruder-one');
  assert.deepEqual([found.username, found.team, found.formerly, found.nameLocked], ['ruder-one', team, ['rude-one'], undefined]);
  assert.deepEqual(found.reports.map((r) => [r.by, r.reason]), [['amy', 'name']]);

  const phone = await online(rude);
  const plain = (await request('/api/admin/rename', boss, { username: 'ruder-one' })).body.username as string;
  assert.match(plain, /^player\d{4}$/);
  await until(() => phone.heard.at(-1)?.username === plain);
  assert.equal(phone.heard.at(-1)!.account!.nameLocked, true, 'their app knows why');
  assert.equal((await me(rude)).account!.nameLocked, true);
  for (const name of ['nice-one', 'rude-one', 'ruder-one', plain.toUpperCase()]) {
    const r = await change(rude, name);
    assert.equal(r.status, 403, name);
    assert.match(r.body.error, /owner gave you this username/);
  }
  assert.equal((await me(rude)).username, plain);
  // The owner sees what they were called, by whichever name, and how it stands.
  for (const name of [plain, 'ruder-one', 'RUDE-ONE']) {
    assert.deepEqual(await about(deputy, name), { username: plain, team, reports: [], formerly: ['ruder-one', 'rude-one'], nameLocked: true });
  }
  assert.equal((await request('/api/admin/players/nobody-at-all', boss)).status, 404);
  assert.equal((await request(`/api/admin/players/${plain}`, amy)).status, 403);
  // An old invitation has their new name on it: the other was taken away.
  const page = (await request('/join/ruder-one')).text;
  assert.match(page, new RegExp(plain));
  assert.doesNotMatch(page, /ruder-one/);

  // Only the owner can let them pick one again, and never the one that was taken away.
  assert.equal((await request('/api/admin/unlock-name', amy, { username: plain })).status, 403);
  assert.equal((await request('/api/admin/unlock-name', rude, { username: plain })).status, 403);
  assert.deepEqual((await request('/api/admin/unlock-name', boss, { username: plain })).body, { ok: true });
  await until(() => phone.heard.at(-1)?.account?.nameLocked === undefined);
  assert.equal((await change(rude, 'ruder-one')).status, 409);
  assert.equal((await register('ruder-one')).status, 409);
  assert.equal((await change(rude, 'nice-one')).body.username, 'nice-one');
  assert.equal((await about(boss, 'nice-one')).nameLocked, undefined);
});

test('rights stay with the account, and nobody can get them by a change of name', async () => {
  const boss = (await logIn('Boss')).body.token as string;
  const tess = await signUp('Tess');
  assert.deepEqual([(await me(tess)).canSetLocation, (await me(boss)).isAdmin, (await me(boss)).canSetLocation], [true, true, true]);
  assert.equal((await change(tess, 'tessa')).status, 200);
  assert.equal((await change(boss, 'chief')).status, 200);
  const [t, b] = [await me(tess), await me(boss)];
  assert.deepEqual([t.username, t.canSetLocation, t.isAdmin], ['tessa', true, undefined]);
  assert.deepEqual([b.username, b.canSetLocation, b.isAdmin], ['chief', true, true]);
  // Still protected from each other's tools, by either name.
  const deputy = (await logIn('Deputy')).body.token as string;
  for (const name of ['chief', 'Boss']) assert.equal((await request('/api/admin/remove', deputy, { username: name })).status, 403);
  // Names with rights that nobody has (yet) are not to be had by changing one's name…
  const amy = (await logIn('amy')).body.token as string;
  for (const name of ['later', 'Boss', 'tess', OWNER.username]) assert.equal((await change(amy, name)).status, 409, name);
  assert.equal((await me(amy)).canSetLocation, undefined);
  // …but by whoever signs up with one, as the owner of the server does.
  assert.equal((await me(await signUp('Later'))).canSetLocation, true);
});

test('the owner is still the owner under another name', async () => {
  const solo = createApp({ ...opts, dbPath: join(dir, 'owner.db'), admins: undefined, locationTesters: undefined });
  const base = `http://localhost:${await solo.listen()}`;
  try {
    const call = async (path: string, token?: string, body?: object) =>
      (await fetch(base + path, {
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        ...(body && { method: 'POST', body: JSON.stringify(body) }),
      })).json() as Promise<any>;
    const token = (await call('/api/register', '', { username: OWNER.username, password: 'secret123' })).token as string;
    (solo.store as unknown as { db: DatabaseSync }).db.prepare('UPDATE players SET created_at = ?').run(OWNER.madeBefore - 1);
    assert.equal((await call('/api/account/username', token, { username: 'someone-else' })).username, 'someone-else');
    const now = (await call('/api/me', token)) as PlayerStats;
    assert.deepEqual([now.username, now.isAdmin, now.canSetLocation], ['someone-else', true, true]);
  } finally {
    await solo.close();
  }
});

test('the latest names are kept for a player; older ones go, but never ones with rights or taken away', () => {
  const store = new Store(join(dir, 'kept.db'));
  try {
    const { id } = store.createPlayer('special', null);
    assert.ok(store.rename(id, 'rude', false));
    assert.ok(store.rename(id, 'n0', true));
    for (let i = 1; i <= 6; i++) assert.ok(store.rename(id, `n${i}`));
    store.freeOldNames(id, 3, new Set(['special']));
    assert.deepEqual(store.formerNames(id), ['n5', 'n4', 'n3', 'rude', 'special']);
    assert.equal(store.nameTaken('n1'), false);
    assert.equal(store.nameTaken('N4'), true);
    assert.equal(store.nameTaken('n4', id), false);
    assert.equal(store.nameTaken('rude', id), true, 'taken away: not even theirs');
    const other = store.createPlayer('n1', null);
    assert.equal(store.rename(id, 'n1'), false);
    assert.equal(store.rename(other.id, 'n5'), false);
    assert.equal(store.playerById(id)!.username, 'n6');
  } finally {
    store.close();
  }
});

test('a game from before usernames could change goes on as it was', () => {
  const path = join(dir, 'before.db');
  const old = new Store(path);
  const { id, token } = old.createPlayer('veteran', null);
  old.close();
  const db = new DatabaseSync(path);
  db.exec('DROP TABLE former_names; DROP TABLE name_locks;');
  db.close();
  const store = new Store(path);
  try {
    assert.equal(store.playerByToken(token)?.username, 'veteran');
    assert.deepEqual([store.nameLocked(id), store.formerNames(id)], [false, []]);
    assert.ok(store.rename(id, 'veteran2'));
    const found = store.playerByAnyName('Veteran')!;
    assert.deepEqual([found.player.id, found.player.username, found.name], [id, 'veteran2', 'veteran']);
  } finally {
    store.close();
  }
});

test('blocking someone outlives a change of their username', () => {
  const bob = { username: 'Bob', key: 'k-bob' };
  const list = withBlocked([], bob, true);
  assert.deepEqual(list, ['bob#k-bob']);
  assert.ok(isBlocked(list, { username: 'bobby', key: 'k-bob' }), 'under another name');
  assert.ok(isBlocked(list, { username: 'BOB' }), 'from a server that sends no keys');
  assert.ok(!isBlocked(list, { username: 'bob', key: 'k-new' }), 'someone else who has the name later');
  assert.ok(!isBlocked(list, { username: 'maya', key: 'k-maya' }));
  // Blocked by the app’s version 1.2 or before: by name, until they are seen with their key.
  assert.ok(isBlocked(['bob'], bob));
  assert.deepEqual(withBlocked(['bob', 'maya'], bob, true), ['maya', 'bob#k-bob'], 'once');
  assert.deepEqual(withBlocked(['bob', 'maya'], bob, false), ['maya']);
  assert.deepEqual(withBlocked(list, { username: 'bobby', key: 'k-bob' }, false), [], 'unblocked under the new name');
});
