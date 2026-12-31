import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { contactCode, MAX_CONTACTS, plainEmail } from '../shared/contacts.js';
import type { Friends, FromContacts } from '../shared/protocol.js';

// Friends from an iPhone's contacts: who finds whom, and that nobody's contacts stay on the server.

const dir = mkdtempSync(join(tmpdir(), 'paperirl-contacts-'));
const app = createApp({
  port: 0, dbPath: join(dir, 'contacts.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 1e6,
  devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, boardCacheMs: 0,
});
const url = `http://localhost:${await app.listen()}`;
after(() => app.close());

const request = async (path: string, token?: string, body?: object) => {
  const headers = { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) };
  const r = await fetch(url + path, { headers, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
  return { status: r.status, body: (await r.json()) as any };
};
interface Someone { token: string; username: string; id: number; key: string }
/** A new player, with a confirmed email (or none), who looks in their contacts (or doesn't). */
const player = async (username: string, email: string | null, on = true): Promise<Someone> => {
  const r = await request('/api/register', undefined, { username, password: 'secret123' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = app.store.playerByName(username)!.id;
  if (email) assert.ok(app.store.setEmail(id, email));
  const who = { ...r.body, id, key: app.store.playerKey(id) };
  if (on) await turn(who, true);
  return who;
};
const ok = async <T>(path: string, who: Someone, body?: object) => {
  const r = await request(path, who.token, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as T;
};
const turn = (who: Someone, on: boolean) => ok<Friends>('/api/friends/contacts/on', who, { on });
const look = (who: Someone, ...emails: string[]) => ok<FromContacts>('/api/friends/contacts', who, { codes: emails.map((e) => contactCode(e)!) });
/** Who someone finds with these addresses in their contacts. */
const finds = async (who: Someone, ...emails: string[]) => (await look(who, ...emails)).found.map((f) => f.player.username).sort();

test('an address is compared as people mean it', () => {
  assert.equal(plainEmail(' Maya@Example.COM '), 'maya@example.com');
  assert.equal(plainEmail('Maya.R.Lopez+games@googlemail.com'), 'mayarlopez@gmail.com');
  assert.equal(plainEmail('m.a+x@example.com'), 'm.a+x@example.com', 'only Gmail sees no difference');
  for (const bad of ['', 'maya', 'maya@home', '@example.com', 'a b@example.com', '+x@gmail.com', `${'a'.repeat(250)}@example.com`]) {
    assert.equal(plainEmail(bad), null, bad);
    assert.equal(contactCode(bad), null, bad);
  }
  assert.match(contactCode('maya@example.com')!, /^[0-9a-f]{24}$/);
  assert.equal(contactCode('MAYA@example.com'), contactCode('maya@example.com'));
  assert.notEqual(contactCode('maya@example.com'), contactCode('noah@example.com'));
});

test('players find each other by the emails in their contacts, once both have turned it on', async () => {
  const wren = await player('wren', 'wren@example.com');
  const nova = await player('nova', 'No.Va@gmail.com', false);
  assert.deepEqual(await finds(wren, 'nova@gmail.com', 'someone.else@example.com'), [], 'nova hasn’t turned it on');
  assert.equal((await ok<Friends>('/api/friends', nova)).contacts, false);
  assert.equal((await turn(nova, true)).contacts, true);
  const { on, found } = await look(wren, 'nova@gmail.com', 'someone.else@example.com', 'wren@example.com');
  assert.equal(on, true);
  // (Not themselves. The app knows by the code whose address it was.)
  assert.deepEqual(found.map((f) => [f.code, f.player.username, f.player.key]), [[contactCode('nova@gmail.com'), 'nova', nova.key]]);
  assert.deepEqual(Object.keys(found[0].player).sort(), ['key', 'level', 'team', 'username', 'value'], 'and nothing about the account, such as its email');
  assert.deepEqual(await finds(nova, 'wren@example.com'), ['wren']);

  // Turned off, it works neither way.
  await turn(nova, false);
  assert.deepEqual(await finds(wren, 'nova@gmail.com'), []);
  assert.deepEqual(await look(nova, 'wren@example.com'), { on: false, found: [] });
  assert.equal((await ok<Friends>('/api/friends', nova)).contacts, false);
});

test('only a confirmed email counts, and the one they have now', async () => {
  const theo = await player('theo_r', null);
  const ines = await player('ines', 'ines@example.com');
  assert.deepEqual(await finds(ines, 'theo@example.com'), []);
  app.store.createEmailLink(theo.id, 'confirm', 'theo@example.com', 60_000);
  assert.deepEqual(await finds(ines, 'theo@example.com'), [], 'not confirmed yet');
  app.store.setEmail(theo.id, 'theo@example.com');
  assert.deepEqual(await finds(ines, 'theo@example.com'), ['theo_r']);
  app.store.removeEmail(theo.id);
  assert.deepEqual(await finds(ines, 'theo@example.com'), []);
});

test('whoever is a friend already, was asked, refused or blocked isn’t suggested', async () => {
  const me = await player('maple_fox', 'maple@example.com');
  const others: Someone[] = [];
  for (const n of [1, 2, 3, 4, 5]) others.push(await player(`other${n}`, `other${n}@example.com`));
  const [friend, asked, refused, blocked, blocker] = others;
  const all = others.map((_, i) => `other${i + 1}@example.com`);
  assert.equal((await finds(me, ...all)).length, 5);
  const about = (path: string, who: Someone, whom: Someone, more = {}) => ok(path, who, { username: whom.username, key: whom.key, ...more });
  await about('/api/friends', me, friend), await about('/api/friends', friend, me);
  await about('/api/friends', me, asked);
  await about('/api/friends', refused, me), await about('/api/friends/drop', me, refused);
  await about('/api/friends/block', me, blocked, { on: true });
  await about('/api/friends/block', blocker, me, { on: true });
  assert.deepEqual(await finds(me, ...all), []);
  for (const o of others) assert.deepEqual(await finds(o, 'maple@example.com'), [], o.username);
});

test('it takes a login, and only codes', async () => {
  assert.equal((await request('/api/friends/contacts', undefined, { codes: [] })).status, 401);
  assert.equal((await request('/api/friends/contacts/on', undefined, { on: true })).status, 401);
  const zed = await player('zed', 'zed@example.com');
  for (const codes of [undefined, 'wren@example.com', ['wren@example.com'], [1, null, {}], []]) {
    assert.deepEqual((await ok<FromContacts>('/api/friends/contacts', zed, { codes })).found, []);
  }
  // A full address book fits, and one that is even bigger is looked up as far as that goes.
  const many = Array.from({ length: MAX_CONTACTS + 10 }, (_, i) => contactCode(`someone${i}@example.com`)!);
  assert.deepEqual((await ok<FromContacts>('/api/friends/contacts', zed, { codes: [contactCode('wren@example.com'), ...many] })).found.map((f) => f.player.username), ['wren']);
  // Not over and over, as a script would.
  let status = 200;
  for (let i = 0; i < 60 && status === 200; i++) status = (await request('/api/friends/contacts', zed.token, { codes: [] })).status;
  assert.equal(status, 429);
});

test('nothing about anyone’s contacts is kept, and turning it on goes with the account', async () => {
  const amy = await player('amy_k', 'amy@example.com');
  const code = contactCode('stranger@example.com')!;
  await look(amy, 'stranger@example.com');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(dir, 'contacts.db'));
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  for (const { name } of tables) assert.ok(!JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all()).includes(code), name);
  const rows = () => (db.prepare('SELECT COUNT(*) AS n FROM findable WHERE player_id = ?').get(amy.id) as { n: number }).n;
  assert.equal(rows(), 1);
  assert.equal((await request('/api/account/delete', amy.token, { password: 'secret123' })).status, 200);
  assert.equal(rows(), 0);
  db.close();
});
