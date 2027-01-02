import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer, type Http2Server, type IncomingHttpHeaders, type ServerHttp2Session, type ServerHttp2Stream } from 'node:http2';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { io as connect, type Socket } from 'socket.io-client';
import { JoinAlerts, LandAlerts, StreakAlerts } from '../server/alerts.js';
import { APP_BUNDLE_ID, readAppleKey } from '../server/apple.js';
import { createApp, OWNER } from '../server/app.js';
import { Store } from '../server/db.js';
import { WORDS } from '../server/lang.js';
import { dayBySun, knownZone, timeIn } from '../server/zones.js';
import { ApplePush, type PushNote, type PushResult } from '../server/push.js';
import { joinedText, takenText, type LostPiece } from '../shared/alerts.js';
import { gridToLngLat, type Cell } from '../shared/grid.js';
import { TEAM_NAMES, type ServerConfig, type Team } from '../shared/protocol.js';

const dir = mkdtempSync(join(tmpdir(), 'paperirl-alerts-'));
const MIN = 60_000, HOUR = 60 * MIN;
const phone = (n: number) => String(n).padStart(64, 'a');
const row = (y: number, n: number, x = 1000): Cell[] => Array.from({ length: n }, (_, i) => ({ x: x + i, y }));

test('the wording: who took how much, the most first', () => {
  assert.equal(takenText({ red: 312 }, WORDS.en), 'Red took 312 of your pixels');
  assert.equal(takenText({ red: 10, blue: 1200 }, WORDS.en), 'Blue and Red took 1,210 of your pixels');
  assert.equal(takenText({ red: 3, blue: 2, yellow: 5 }, WORDS.en), 'Yellow, Red and Blue took 10 of your pixels');
});

test('the wording with friends: they go by their username, before the teams of whoever else took some', () => {
  const by = (username: string, team: Team, n: number) => ({ username, team, n });
  const fox = by('maple_fox', 'red', 200);
  assert.equal(takenText({ red: 200 }, WORDS.en, [fox]), 'maple_fox took 200 of your pixels');
  assert.equal(takenText({ red: 200 }, WORDS.es, [fox]), 'maple_fox te quitó 200 píxeles');
  assert.equal(takenText({ red: 312 }, WORDS.en, [fox]), 'maple_fox and Red took 312 of your pixels', 'someone else on Red too');
  assert.equal(takenText({ red: 200, blue: 900 }, WORDS.es, [fox]), 'maple_fox y Azul te quitaron 1,100 píxeles');
  assert.equal(takenText({ red: 200, blue: 300 }, WORDS.en, [fox, by('nova', 'blue', 300)]), 'nova and maple_fox took 500 of your pixels');
  // Many: the ones who took the most are named, and the others count for their team.
  const many = [fox, by('nova', 'red', 5), by('ines', 'blue', 30), by('theo_r', 'blue', 20)];
  assert.equal(takenText({ red: 205, blue: 50 }, WORDS.en, many), 'maple_fox, ines, theo_r and Red took 255 of your pixels');
  // Someone who changed teams in between is one friend.
  assert.equal(takenText({ red: 200, blue: 7 }, WORDS.en, [fox, by('maple_fox', 'blue', 7)]), 'maple_fox took 207 of your pixels');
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
  assert.deepEqual(s.store.lastAlert(s.alice.id), { at: s.now, taken: { red: 32 }, friends: [], x: 1040, y: 1 }, 'the middle of the biggest piece');
  assert.deepEqual(await s.later(MIN), [], 'only once');

  // At most every few hours; what is taken meanwhile is told then.
  s.take(row(1, 11, 1012), 'blue', s.cleo.id);
  s.take(row(1, 12, 1023), 'red', s.bob.id);
  assert.deepEqual(await s.later(HOUR), []);
  assert.deepEqual(await s.later(2 * HOUR), ['Blue took 11 of your pixels']);
  s.take(row(1, 10, 1050), 'red', s.bob.id);
  assert.deepEqual(await s.later(3 * HOUR), ['Red took 17 of your pixels'], 'with the 7 from before');
  // Taking from the takers is theirs to hear about, and they have no alerts on.
  s.take(row(1, 60), 'green', s.alice.id);
  assert.deepEqual(await s.later(4 * HOUR), []);
  assert.deepEqual(s.store.playersWithLosses(), []);
  s.store.close();
});

test('an alert is about one team: a few pixels that others took before are not in it', async () => {
  const s = setup('oneteam');
  const { alice, bob, cleo, store } = s;
  const dana = store.createPlayer('Dana', null);
  store.setTeam(dana.id, 'yellow');
  const pieces = () => store.lostPieces(alice.id, store.lastAlert(alice.id)!.at);
  s.take(row(1, 200), 'green', alice.id);
  s.take(row(1, 2), 'red', bob.id);
  assert.deepEqual(await s.later(4 * HOUR), []);
  s.take(row(1, 7, 1010), 'blue', cleo.id);
  s.now += HOUR;
  s.take(row(1, 50, 1100), 'yellow', dana.id);
  assert.deepEqual(await s.later(6 * MIN), ['Yellow took 50 of your pixels']);
  assert.deepEqual(store.lastAlert(alice.id), { at: s.now, taken: { yellow: 50 }, friends: [], x: 1125, y: 1 });
  assert.deepEqual(pieces(), [{ team: 'yellow', loop: false, runs: [1, 1100, 1149] }], 'nor does it play them');
  // Those of the others still count toward an alert of their own.
  assert.deepEqual(await s.later(4 * HOUR), []);
  s.now = Date.UTC(2027, 0, 6, 15, 0);
  s.take(row(1, 3, 1020), 'blue', cleo.id);
  assert.deepEqual(await s.later(6 * MIN), ['Blue took 10 of your pixels']);
  assert.deepEqual(pieces(), [{ team: 'blue', loop: false, runs: [1, 1010, 1016] }, { team: 'blue', loop: false, runs: [1, 1020, 1022] }]);
  store.close();
});

test('two teams that take a lot get an alert each, the one that took more first', async () => {
  const s = setup('twoteams');
  const { alice, bob, cleo, store } = s;
  const last = () => store.friendsNamed(alice.id, store.lastAlert(alice.id)!.friends);
  s.take(row(1, 200), 'green', alice.id);
  s.take(row(1, 20), 'red', bob.id);
  s.take(row(1, 30, 1100), 'blue', cleo.id);
  // Apple can't be reached the first time: the other team's wait as they were.
  s.says = () => 'later';
  assert.deepEqual(await s.later(6 * MIN), ['Blue took 30 of your pixels']);
  s.says = () => 'sent';
  assert.deepEqual(await s.later(10 * MIN), ['Blue took 30 of your pixels']);
  assert.deepEqual(await s.later(2 * HOUR), [], 'at most every few hours');
  assert.deepEqual(await s.later(HOUR), ['Red took 20 of your pixels']);
  assert.deepEqual(store.playersWithLosses(), []);
  // A friend is only named, and waited for, in the alert about the team they took some for.
  store.askFriend(alice.id, cleo.id);
  store.askFriend(cleo.id, alice.id);
  s.now = Date.UTC(2027, 0, 6, 15, 0);
  s.take(row(1, 40, 1040), 'red', bob.id);
  s.take(row(1, 12, 1150), 'blue', cleo.id);
  assert.deepEqual(await s.later(6 * MIN), ['Red took 40 of your pixels']);
  assert.deepEqual(last(), []);
  assert.deepEqual(await s.later(3 * HOUR), ['Cleo took 12 of your pixels']);
  assert.deepEqual(last(), [{ username: 'Cleo', team: 'blue', n: 12 }]);
  store.close();
});

test('a friend who takes some is named, an hour after they were there', async () => {
  const s = setup('friend');
  const { alice, bob, cleo, store } = s;
  const last = () => {
    const alert = store.lastAlert(alice.id)!;
    return store.friendsNamed(alice.id, alert.friends);
  };
  store.askFriend(alice.id, bob.id);
  s.take(row(1, 200), 'green', alice.id);
  s.take(row(1, 20), 'red', bob.id);
  assert.deepEqual(await s.later(6 * MIN), ['Red took 20 of your pixels'], 'only asked: not friends yet');

  store.askFriend(bob.id, alice.id);
  s.now += 3 * HOUR;
  s.take(row(1, 20, 1020), 'red', bob.id);
  assert.deepEqual(await s.later(40 * MIN), [], 'so that nobody can follow them with it');
  s.take(row(1, 5, 1040), 'red', bob.id);
  assert.deepEqual(await s.later(59 * MIN), [], 'an hour after the last of it');
  assert.deepEqual(await s.later(MIN), ['Bob took 25 of your pixels']);
  assert.deepEqual(last(), [{ username: 'Bob', team: 'red', n: 25 }]);
  assert.equal(s.sent.at(-1)!.note.player, undefined, 'tapping it shows the land, not their profile');

  // What others took isn't in it. Apple can't be reached the first time.
  s.now += 3 * HOUR;
  s.take(row(1, 30, 1050), 'red', bob.id);
  s.take(row(1, 10, 1080), 'blue', cleo.id);
  s.says = () => 'later';
  assert.deepEqual(await s.later(HOUR), ['Bob took 30 of your pixels']);
  assert.deepEqual(last(), [{ username: 'Bob', team: 'red', n: 25 }], 'the one before, as this one was not told');
  s.says = () => 'sent';
  assert.deepEqual(await s.later(10 * MIN), ['Bob took 30 of your pixels']);
  // By their new name, and by none once they aren't friends any more.
  assert.equal(store.rename(bob.id, 'Bobby'), true);
  assert.deepEqual(last(), [{ username: 'Bobby', team: 'red', n: 30 }]);
  assert.deepEqual(await s.later(3 * HOUR), ['Blue took 10 of your pixels']);
  s.now = Date.UTC(2027, 0, 6, 15, 0);
  s.take(row(1, 15, 1100), 'red', bob.id);
  store.dropFriend(alice.id, bob.id);
  assert.deepEqual(last(), []);
  assert.deepEqual(await s.later(6 * MIN), ['Red took 15 of your pixels'], 'and nothing to wait for');
  assert.deepEqual(store.lastAlert(alice.id)!.friends, []);

  // Deleting their account leaves nothing of them behind.
  store.askFriend(alice.id, cleo.id);
  store.askFriend(cleo.id, alice.id);
  s.take(row(1, 12, 1120), 'blue', cleo.id);
  assert.deepEqual(store.friendLosses(alice.id).map((f) => [f.id, f.n]), [[cleo.id, 12]]);
  store.deletePlayer(cleo.id);
  assert.deepEqual(store.friendLosses(alice.id), []);
  assert.deepEqual(await s.later(3 * HOUR), ['Blue took 12 of your pixels']);
  store.close();
});

test('what was taken is kept in the order it went, for the app to play it, until the next alert', async () => {
  const s = setup('replay');
  const { alice, bob, cleo, store } = s;
  s.take(row(1, 60).concat(row(2, 60), row(3, 60)), 'green', alice.id);
  const pieces = () => store.lostPieces(alice.id, store.lastAlert(alice.id)?.at ?? 0);
  // Right to left along a row, then a loop: some of what's inside was hers, a gap in it wasn't.
  s.take(row(1, 12).reverse(), 'red', bob.id);
  const inside = row(2, 5).concat(row(3, 5, 1001), row(4, 5));
  const painted = store.paintCells(row(1, 2, 1012).concat(inside), 'red', bob.id);
  s.alerts.taken(painted, 'red', bob.id, { from: 2, id: 77 });
  // A big one fills in batch by batch, with others drawing meanwhile.
  const fill = (cells: Cell[]) => s.alerts.taken(store.paintCells(cells, 'red', bob.id), 'red', bob.id, { from: 0, id: 78 });
  fill(row(2, 5, 1020));
  s.take(row(1, 3, 1040), 'blue', cleo.id);
  fill(row(3, 5, 1020));
  assert.deepEqual(pieces(), [], 'not told yet');
  s.says = () => 'later';
  await s.later(6 * MIN);
  assert.deepEqual(pieces(), []);
  s.says = () => 'sent';
  assert.deepEqual(await s.later(11 * MIN), ['Red took 34 of your pixels']);
  const trail = Array.from({ length: 12 }, (_, i) => [1, 1011 - i, 1011 - i]).flat();
  assert.deepEqual(pieces(), [
    { team: 'red', loop: false, runs: trail },
    { team: 'red', loop: false, runs: [1, 1012, 1013] },
    { team: 'red', loop: true, runs: [2, 1000, 1004, 3, 1001, 1005] },
    { team: 'red', loop: true, runs: [2, 1020, 1024, 3, 1020, 1024] },
  ]);
  // The next one has only what wasn't told yet.
  s.take(row(1, 11, 1045), 'blue', cleo.id);
  assert.equal(pieces().length, 4, 'until then, the last one plays');
  await s.later(4 * HOUR);
  assert.deepEqual(pieces(), [{ team: 'blue', loop: false, runs: [1, 1040, 1042] }, { team: 'blue', loop: false, runs: [1, 1045, 1055] }]);
  // It goes with whoever took it, too.
  store.deletePlayer(cleo.id);
  assert.deepEqual(pieces(), []);
  store.close();
});

test('a database from before friends were named keeps its alerts, and an earlier version of the server still works with this one', () => {
  const s = setup('older');
  s.store.askFriend(s.alice.id, s.bob.id);
  s.store.askFriend(s.bob.id, s.alice.id);
  s.store.saveAlert(s.alice.id, { at: 5, taken: { red: 32 }, friends: [], x: 1040, y: 1 });
  s.store.close();
  const file = join(dir, 'older.db');
  let db = new DatabaseSync(file);
  db.exec('DROP TABLE friend_losses; DROP TABLE lost_pixels; ALTER TABLE alerts DROP COLUMN friends');
  db.close();
  let store = new Store(file, 21);
  assert.deepEqual(store.lastAlert(s.alice.id), { at: 5, taken: { red: 32 }, friends: [], x: 1040, y: 1 });
  store.addFriendLoss(s.alice.id, { id: s.bob.id, team: 'red', n: 7, last_at: 5 });
  store.close();
  // What the version before does: it knows neither the column nor the table.
  db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.prepare('INSERT OR REPLACE INTO alerts (player_id, at, taken, x, y) VALUES (?, ?, ?, ?, ?)').run(s.alice.id, 6, '{"blue":11}', 1, 2);
  for (const table of ['sessions', 'friends']) db.prepare(`DELETE FROM ${table} WHERE player_id = ?`).run(s.bob.id);
  db.prepare('DELETE FROM players WHERE id = ?').run(s.bob.id);
  db.close();
  store = new Store(file, 21);
  assert.deepEqual(store.lastAlert(s.alice.id), { at: 6, taken: { blue: 11 }, friends: [], x: 1, y: 2 });
  assert.deepEqual(store.friendLosses(s.alice.id), []);
  store.close();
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

// ---------- new players, for whoever looks after the game ----------
test('the wording: who has joined, a few by name, and how many players there are', () => {
  const joined = (names: string, team: Team = 'red') => names.split(' ').map((username) => ({ username, team }));
  assert.deepEqual(joinedText(joined('maple_fox', 'yellow'), 24), { title: 'New player: maple_fox', body: 'On Team Yellow. That makes 24 players.' });
  assert.deepEqual(joinedText(joined('first'), 1).body, 'On Team Red. That makes 1 player.');
  assert.deepEqual(joinedText(joined('ann ben'), 1200), { title: '2 new players', body: 'ann and ben. That makes 1,200 players.' });
  assert.equal(joinedText(joined('ann ben cleo dan eve'), 30).body, 'ann, ben, cleo, dan and eve. That makes 30 players.');
  assert.deepEqual(joinedText(joined('ann ben cleo dan eve fay gus'), 32), { title: '7 new players', body: 'ann, ben, cleo, dan, eve and 2 more. That makes 32 players.' });
});

/** A store with a clock, someone who looks after the game with this alert on, and a stand-in for Apple. */
function owned(name: string) {
  const store = new Store(join(dir, `${name}.db`), 21);
  const boss = store.createPlayer('Boss', null);
  store.createPlayer('Early', null);
  const sent: { device: string; note: PushNote }[] = [];
  const o = {
    store, boss, sent,
    owners: [boss] as { id: number }[],
    now: Date.UTC(2027, 0, 5, 8, 0), // 3 at night in New York
    says: 'sent' as PushResult,
    alerts: null as unknown as JoinAlerts,
    start: () =>
      (o.alerts = new JoinAlerts(store, { ready: true, send: async (device, note) => (sent.push({ device, note }), o.says) }, () => o.owners, {}, () => o.now)),
    on: () => store.addPushDevice(boss.token, phone(1), boss.id, 'America/New_York', ['joined']),
    join: (...names: string[]) => names.map((n) => store.createPlayer(n, null)),
    /** What was sent after this much more time. */
    async later(ms = 0) {
      o.now += ms;
      const before = sent.length;
      await o.alerts.tick();
      return sent.slice(before).map((x) => x.note.title);
    },
  };
  o.start();
  o.on();
  return o;
}

test('each new account is told, once, at any hour; also after a restart', async () => {
  const o = owned('joined');
  assert.deepEqual(await o.later(), [], 'not the players there were already');
  const [ann] = o.join('Ann');
  assert.deepEqual(await o.later(), ['New player: Ann'], 'at 3 at night');
  assert.deepEqual(o.sent, [{
    device: phone(1),
    note: { title: 'New player: Ann', body: `On Team ${TEAM_NAMES[ann.team]}. That makes 3 players.`, kind: 'joined', player: 'Ann', replaces: `joined-${ann.id - 1}`, keep: 24 * 3600 },
  }]);
  assert.deepEqual(await o.later(MIN), [], 'only once');
  o.join('Ben', 'Cleo');
  assert.deepEqual(await o.later(MIN), ['2 new players']);
  assert.equal(o.sent.at(-1)!.note.body, 'Ben and Cleo. That makes 5 players.');
  assert.ok(!('player' in o.sent.at(-1)!.note));
  // The server starts again, with someone joining just before.
  o.join('Dan');
  o.start();
  assert.deepEqual(await o.later(), ['New player: Dan']);
  o.start();
  assert.deepEqual(await o.later(), []);
  // An account that was deleted at once isn't told, and the next one is.
  o.store.deletePlayer(o.join('Eve')[0].id);
  assert.deepEqual(await o.later(), []);
  o.join('Fay');
  assert.deepEqual(await o.later(), ['New player: Fay']);
  o.store.close();
});

test('turned off, or by someone who no longer looks after the game: nothing, and nothing later either', async () => {
  const o = owned('joinedoff');
  o.store.addPushDevice(o.boss.token, phone(1), o.boss.id, 'America/New_York', ['land', 'streak']);
  o.join('Ann');
  assert.deepEqual(await o.later(), []);
  o.on();
  assert.deepEqual(await o.later(MIN), [], 'only who joins from then on');
  o.owners = [];
  o.join('Ben');
  assert.deepEqual(await o.later(), []);
  o.owners = [o.boss];
  o.join('Cleo');
  assert.deepEqual(await o.later(), ['New player: Cleo']);
  // A phone that is gone is forgotten.
  o.says = 'gone';
  o.join('Dan');
  assert.deepEqual(await o.later(), ['New player: Dan']);
  assert.equal(o.store.hasPushDevice(o.boss.id, 'joined'), false);
  o.store.close();
});

test("when Apple can't be reached, new players are told later, with who joined since", async () => {
  const o = owned('joinedlater');
  o.says = 'later';
  o.join('Ann');
  assert.deepEqual(await o.later(), ['New player: Ann']);
  o.says = 'sent';
  assert.deepEqual(await o.later(5 * MIN), [], 'not at once');
  o.join('Ben');
  assert.deepEqual(await o.later(5 * MIN), ['2 new players']);
  assert.equal(o.sent[0].note.replaces, o.sent[1].note.replaces, 'in the place of the first one, should that have come after all');
  o.join('Cleo');
  assert.deepEqual(await o.later(), ['New player: Cleo']);
  assert.notEqual(o.sent[2].note.replaces, o.sent[1].note.replaces, 'next to it');
  o.store.close();
});

test('many new players in an hour come together', async () => {
  const o = owned('joinedmany');
  const told: string[] = [];
  for (let i = 1; i <= 30; i++) {
    o.join(`P${i}`);
    told.push(...(await o.later(MIN)));
  }
  assert.deepEqual(told, Array.from({ length: 10 }, (_, i) => `New player: P${i + 1}`));
  assert.deepEqual(await o.later(30 * MIN), [], 'the first was a minute less than an hour ago');
  assert.deepEqual(await o.later(MIN), ['20 new players']);
  assert.match(o.sent.at(-1)!.note.body, /^P11, P12, P13, P14, P15 and 15 more\. /);
  o.store.close();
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
  const forSeconds = () => Number(got.at(-1)!.headers['apns-expiration']) - Date.now() / 1000;
  assert.ok(Math.abs(forSeconds() - 2 * 3600) < 60);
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
  // One about a player, that doesn't take the place of the last.
  await push.send(phone(8), { title: 'New player: Ann', body: '…', kind: 'joined', player: 'Ann', replaces: 'joined-7', keep: 24 * 3600 });
  assert.deepEqual(got.at(-1)!.body, { aps: { alert: { title: 'New player: Ann', body: '…' }, sound: 'default', 'thread-id': 'joined' }, kind: 'joined', player: 'Ann' });
  assert.equal(got.at(-1)!.headers['apns-collapse-id'], 'joined-7');
  assert.ok(Math.abs(forSeconds() - 24 * 3600) < 60);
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
    devLocationAllowed: true, nearbyRadius: 1024, hoodProvider: null, admins: ['Boss'], locationTesters: [],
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
    assert.deepEqual(alert.friends, []);
    // (Each move of 5 pixels is a piece: which way, but not when.)
    const cells = (pieces: LostPiece[]) => pieces.flatMap(({ runs }) => Array.from({ length: runs.length / 3 }, (_, k) => runs.slice(k * 3, k * 3 + 3)).flatMap(([y, a, b]) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, y])));
    assert.deepEqual(cells(alert.replay), Array.from({ length: 21 }, (_, i) => [600_010 + i, 700_000]));
    assert.deepEqual(Object.keys(alert.replay[0]).sort(), ['loop', 'runs', 'team']);

    // Once they are friends, Ann reads who it was, in the alert and in the app.
    await ask('/api/friends', ann, { username: 'Ben' });
    await ask('/api/friends', ben, { username: 'Ann' });
    now += 3 * HOUR;
    await walk(ben, 600_035, 600_045);
    now += HOUR;
    await app.sendAlerts();
    const said = got.filter((g) => g.body.kind === 'land').at(-1)!;
    assert.equal(said.body.aps.alert.title, 'Ben took 11 of your pixels');
    const named = (await ask('/api/alerts/last', ann)).body.alert;
    assert.deepEqual(named.friends, [{ username: 'Ben', team: 'red', n: 11 }]);
    assert.equal(takenText(named.taken, WORDS.en, named.friends), said.body.aps.alert.title);
    assert.doesNotMatch(JSON.stringify(said.body), /[67]00000/, 'the place is not sent through Apple');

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
    assert.match(await policy(url), /that alert says your username, how many pixels, and\s+where on the map it was/);
    const without = createApp({ port: 0, dbPath: join(dir, 'without.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120, devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null });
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

test('signing up tells the owner’s iPhone at once, and nobody else can have that', async () => {
  answer = (device) => (/^0+$/.test(device) ? { status: 400, reason: 'BadDeviceToken' } : { status: 200 });
  push.ready = true;
  const dbPath = join(dir, 'owner.db');
  // (As the live server: the owner is an account from before the game was out.)
  const app = createApp({
    port: 0, dbPath, gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120,
    devLocationAllowed: false, nearbyRadius: 1024, hoodProvider: null, push,
  });
  const url = `http://localhost:${await app.listen()}`;
  const post = async (path: string, body: object, token?: string) => {
    const r = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const signUp = async (username: string) => (await post('/api/register', { username, password: 'secret123' })).body.token as string;
  try {
    const owner = await signUp(OWNER.username), ann = await signUp('Ann');
    const db = new DatabaseSync(dbPath);
    db.prepare('UPDATE players SET created_at = ? WHERE username = ?').run(OWNER.madeBefore - 1, OWNER.username);
    db.close();
    const has = (name: string) => app.store.hasPushDevice(app.store.playerByName(name)!.id, 'joined');
    assert.deepEqual(await post('/api/alerts', { device: phone(4), zone: 'UTC', kinds: ['joined'] }, ann), { status: 400, body: { error: 'Alerts about what?' } });
    assert.equal((await post('/api/alerts', { device: phone(4), zone: 'UTC', kinds: ['land', 'joined'] }, ann)).status, 200);
    assert.equal(has('Ann'), false, 'only the ones for everybody');
    assert.equal((await post('/api/alerts', { device: phone(5), zone: 'UTC', kinds: ['joined'] }, owner)).status, 200);
    assert.equal(has(OWNER.username), true);

    let before = got.length;
    await signUp('Ben');
    for (let i = 0; got.length === before && i < 100; i++) await new Promise((r) => setTimeout(r, 10));
    const team = TEAM_NAMES[app.store.playerByName('Ben')!.team];
    assert.deepEqual(got.slice(before).map((g) => [g.headers[':path'], g.body.aps.alert, g.body.kind, g.body.player]), [
      [`/3/device/${phone(5)}`, { title: 'New player: Ben', body: `On Team ${team}. That makes 3 players.` }, 'joined', 'Ben'],
    ]);
    before = got.length;
    assert.equal((await post('/api/register', { username: 'Ben', password: 'secret123' })).status, 409);
    await post('/api/login', { username: 'Ben', password: 'secret123' });
    await app.sendAlerts();
    assert.equal(got.length, before, 'not for a name that was refused, or for logging in');
    await post('/api/alerts/off', {}, owner);
    await signUp('Cleo');
    await app.sendAlerts();
    assert.equal(got.length, before, 'turned off');
    assert.match(await (await fetch(`${url}/privacy`)).text(), /When you start playing, whoever looks after\s+the game may get one too/);
  } finally {
    await app.close();
  }
});
