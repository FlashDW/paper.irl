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
  devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 60_000,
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
const idOf = (username: string) => app.store.playerByName(username)!.id;
const keyOf = async (username: string) => (await request(`/api/players/${username}`)).body.key as string;
/** Moves a player's changes of username that much into the past. */
const later = (username: string, hours: number) =>
  (app.store as unknown as { db: DatabaseSync }).db
    .prepare('UPDATE former_names SET changed_at = changed_at - ? WHERE player_id = ?').run(hours * 3600_000, idOf(username));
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

test('a name someone gave up is free for anyone at once', async () => {
  const lea = await signUp('Lea');
  const kai = await signUp('kai');
  assert.equal((await change(kai, 'lea')).status, 409, 'not while they have it');
  assert.equal((await change(lea, 'leah')).status, 200);
  // Somebody else changes theirs to it, and a new player signs up with the one that frees.
  assert.equal((await change(kai, 'lea')).body.username, 'lea');
  const kai2 = await signUp('Kai');
  assert.equal((await change(lea, 'Lea')).status, 409, 'now it is that player’s');
  assert.deepEqual([(await me(lea)).username, (await me(kai)).username, (await me(kai2)).username], ['leah', 'lea', 'Kai']);
  // Given up again, it's anyone's again: also whoever had it first.
  assert.equal((await change(kai, 'kai.old')).status, 200);
  assert.equal((await change(lea, 'lea')).body.username, 'lea');
  assert.deepEqual(app.store.formerNames(idOf('lea')), ['leah'], 'what they had before, without the one they have');
  assert.deepEqual(app.store.formerNames(idOf('kai.old')), ['lea', 'kai']);
});

test('what was sent out under an old name works until somebody else has the name', async () => {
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

  // Then it is that player's, in every way.
  const taker = await register('theo');
  assert.equal(taker.status, 200);
  const password = await request('/api/login', undefined, { username: 'theo', password: 'secret123' });
  assert.equal(password.body.username, 'theo', 'logs in the one who has it (here with the same password)');
  mails.length = 0;
  assert.equal((await request('/api/password/forgot', undefined, { login: 'theo' })).status, 200);
  assert.equal((await request('/api/password/forgot', undefined, { login: 'theo_r' })).status, 200);
  await until(() => mails.length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.match(mails.map((m) => m.text).join(), /theo_r/);
  assert.equal(mails.length, 1, 'none for the name that is another’s now, who has no email');
  assert.equal((await register('another', 'theo')).body.friend, 'theo');
  assert.equal(app.store.inviteOf(idOf('another'))!.inviter, idOf('theo'));
});

test('reports and the owner’s tools reach the player that was meant, whoever has the username by now', async () => {
  const [boss, amy] = [await signUp('Boss'), await signUp('amy')];
  const zed = await signUp('zed');
  const key = await keyOf('zed');
  assert.equal((await change(zed, 'zack')).status, 200);
  const zed2 = await signUp('zed'); // (someone else, who did nothing wrong)
  const other = await keyOf('zed');
  assert.notEqual(other, key);

  // From a profile opened before: the key says who it was.
  assert.equal((await request('/api/report', amy, { username: 'zed', key, reason: 'cheating' })).status, 200);
  assert.deepEqual((await about(boss, 'zack')).reports.map((r) => r.reason), ['cheating']);
  assert.deepEqual((await about(boss, 'zed')).reports, []);
  const old = (await request(`/api/admin/players/zed?key=${key}`, boss)).body.player as ReportedPlayer;
  assert.deepEqual([old.username, old.key, old.formerly], ['zack', key, ['zed']]);
  assert.equal((await request('/api/admin/dismiss', boss, { username: 'zed', key })).status, 200);
  assert.deepEqual((await about(boss, 'zack')).reports, []);
  assert.equal((await request('/api/report', zed, { username: 'zed', key, reason: 'other' })).status, 400, 'that is themselves');
  // A key that goes with nobody who had that name: nothing is done to anyone.
  for (const path of ['rename', 'remove', 'reset-link', 'unlock-name', 'dismiss']) {
    assert.equal((await request(`/api/admin/${path}`, boss, { username: 'zed', key: 'nobody-has' })).status, 404, path);
    assert.equal((await request(`/api/admin/${path}`, boss, { username: 'amy', key })).status, 404, path);
  }
  // The worst mix-up there could be: removing the one who has the name now.
  assert.equal((await request('/api/admin/remove', boss, { username: 'zed', key })).status, 200);
  assert.equal((await request('/api/me', zed)).status, 401, 'gone');
  assert.equal((await me(zed2)).username, 'zed');
  // The app before version 1.3 sends no key: whoever has the name.
  assert.equal((await request('/api/report', amy, { username: 'zed', reason: 'other' })).status, 200);
  assert.deepEqual((await about(boss, 'zed')).reports.map((r) => r.by), ['amy']);
});

test('two changes a day', async () => {
  const pat = await signUp('pat0');
  assert.equal((await change(pat, 'pat0')).status, 200, 'the one they have: nothing to do');
  assert.equal((await change(pat, 'pat1')).status, 200);
  later('pat1', 1);
  assert.equal((await change(pat, 'Pat1')).status, 200, 'other letters in upper case are a change too');
  const over = await change(pat, 'pat3');
  assert.deepEqual([over.status, over.body.error], [429, 'You can change your username 2 times a day. Try again in 23 hours.']);
  assert.equal((await change(pat, 'pat0')).status, 429, 'also back to the one before');
  assert.equal((await change(pat, 'maya')).status, 409, 'a taken one is still said to be');
  assert.equal((await me(pat)).username, 'Pat1');
  // A day after the first of the two, one more; then a day after the second.
  later('pat1', 22.5);
  assert.match((await change(pat, 'pat3')).body.error, /Try again in 1 hour\.$/);
  later('pat1', 0.6);
  assert.equal((await change(pat, 'pat3')).body.username, 'pat3');
  assert.match((await change(pat, 'pat4')).body.error, /Try again in 1 hour\.$/);
  later('pat3', 1);
  assert.equal((await change(pat, 'pat4')).status, 200);
  assert.match((await change(pat, 'pat5')).body.error, /Try again in 23 hours\.$/);
  // It still counts after the server restarts: the changes are in the database.
  const again = new Store(opts.dbPath);
  assert.ok(Date.now() - again.nameChangedAt(idOf('pat4'), 1)! < 2 * 3600_000);
  assert.equal(again.nameChangedAt(idOf('maya')), undefined);
  again.close();
});

test('someone the owner gave a plain name can’t change it, until the owner lets them', async () => {
  const boss = (await logIn('Boss')).body.token as string;
  const amy = (await logIn('amy')).body.token as string;
  const deputy = await signUp('Deputy');
  const rude = await signUp('rude-one');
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
    assert.deepEqual(await about(deputy, name), { username: plain, key: found.key, team, reports: [], formerly: ['ruder-one', 'rude-one'], nameLocked: true });
  }
  assert.equal((await request('/api/admin/players/nobody-at-all', boss)).status, 404);
  assert.equal((await request(`/api/admin/players/${plain}`, amy)).status, 403);
  // An old invitation has their new name on it: the other was taken away.
  const page = (await request('/join/ruder-one')).text;
  assert.match(page, new RegExp(plain));
  assert.doesNotMatch(page, /ruder-one/);

  // The name that was taken away is for nobody. (The one they had before, which they gave up themselves, is.)
  for (const name of ['ruder-one', 'Ruder-One']) {
    assert.deepEqual([(await register(name)).status, (await change(amy, name)).status], [409, 409], name);
  }
  await signUp('Rude-One');

  // Only the owner can let them pick one again. The one that was taken away can be theirs again then, nobody else's.
  assert.equal((await request('/api/admin/unlock-name', amy, { username: plain })).status, 403);
  assert.equal((await request('/api/admin/unlock-name', rude, { username: plain })).status, 403);
  assert.deepEqual((await request('/api/admin/unlock-name', boss, { username: plain })).body, { ok: true });
  await until(() => phone.heard.at(-1)?.account?.nameLocked === undefined);
  for (const name of ['ruder-one', 'Ruder-One']) {
    assert.deepEqual([(await register(name)).status, (await change(amy, name)).status], [409, 409], name);
  }
  assert.equal((await change(rude, 'Ruder-One')).body.username, 'Ruder-One', 'the owner’s change isn’t one of their two a day');
  assert.equal((await change(rude, 'nice-one')).status, 429);
  // Once they have it back, it's a name like any other: free for others when they give it up.
  later('ruder-one', 24);
  assert.equal((await change(rude, 'nice-one')).body.username, 'nice-one');
  await signUp('ruder-one');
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
  // …but by whoever signs up with one, as the owner of the server does. Not while the account is there
  // that had it: these are the names that do stay their players'.
  assert.equal((await me(await signUp('Later'))).canSetLocation, true);
  for (const name of ['boss', 'Tess']) assert.equal((await register(name)).status, 409, name);
  assert.equal((await change(tess, 'Tess')).body.username, 'Tess', 'they can have it back');
  assert.equal((await me(tess)).canSetLocation, true);
  assert.equal((await request('/api/account/delete', tess, { password: 'secret123' })).status, 200);
  assert.equal((await me(await signUp('tess'))).canSetLocation, true, 'gone with the account');
});

test('rights by a name go to the one who has it, not to who had it before', async () => {
  // Someone gives up a name, someone else takes it, and only then it is given rights.
  const path = join(dir, 'later.db');
  const first = new Store(path);
  const was = first.createPlayer('robin', null);
  assert.ok(first.rename(was.id, 'robin2'));
  const is = first.createPlayer('Robin', null);
  first.close();
  const then = createApp({ ...opts, dbPath: path, admins: ['robin'], locationTesters: ['ROBIN'] });
  const base = `http://localhost:${await then.listen()}`;
  try {
    const rights = async (token: string) => {
      const p = (await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${token}` } })).json()) as PlayerStats;
      return [p.username, p.isAdmin, p.canSetLocation];
    };
    assert.deepEqual(await rights(was.token), ['robin2', undefined, undefined]);
    assert.deepEqual(await rights(is.token), ['Robin', true, true]);
  } finally {
    await then.close();
  }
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

test('the latest names a player had are remembered; older ones go, but never ones with rights or taken away', () => {
  const store = new Store(join(dir, 'kept.db'));
  try {
    const { id } = store.createPlayer('special', null);
    assert.ok(store.rename(id, 'rude', false));
    assert.ok(store.rename(id, 'n0', true));
    for (let i = 1; i <= 6; i++) assert.ok(store.rename(id, `n${i}`));
    store.forgetOldNames(id, 3, new Set(['special']));
    assert.deepEqual(store.formerNames(id), ['n5', 'n4', 'n3', 'rude', 'special']);
    assert.deepEqual([store.playerByAnyName('n1'), store.playerByAnyName('N4')?.player.id], [undefined, id]);
    assert.deepEqual([store.nameTaken('n4'), store.nameTaken('n6'), store.nameTaken('n6', id)], [false, true, false]);
    assert.deepEqual([store.nameTaken('rude'), store.nameTaken('rude', id)], [true, false], 'taken away: only theirs');
    assert.throws(() => store.createPlayer('RUDE', null), /UNIQUE/);
    // Another player has one now, and then one after them: the last who had it, unless their key is given.
    const [b, c] = [store.createPlayer('n4', null), store.createPlayer('nobody', null)];
    assert.equal(store.rename(id, 'n4'), false);
    assert.ok(store.rename(b.id, 'b') && store.rename(c.id, 'n4') && store.rename(c.id, 'c'));
    const who = (key?: string) => store.playerByAnyName('N4', key)?.player.username;
    assert.equal(who(), 'c');
    assert.deepEqual([id, b.id, c.id].map((p) => who(store.playerKey(p))), ['n6', 'b', 'c']);
    assert.equal(who('someone'), undefined);
    assert.equal(store.playerByAnyName('n6', store.playerKey(b.id)), undefined, 'never had that one');
    // Everything about a player goes with their account.
    store.deletePlayer(c.id);
    assert.equal(who(), 'b');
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
