import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp, type AppOptions } from '../server/app.js';
import { Store } from '../server/db.js';
import { OPENED, OwnerMail, reportsMail, weekMail, type OwnerMailTimings } from '../server/ownerMail.js';
import type { Mail } from '../server/mail.js';
import type { ReportReason, Team } from '../shared/protocol.js';

// The emails to whoever looks after the game: a summary of the week, and players' reports.
const dir = mkdtempSync(join(tmpdir(), 'paperirl-ownermail-'));
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** A Monday, 18:00 UTC (1 PM in New York). */
const MONDAY = Date.UTC(2026, 11, 28, 18);
const NEW_YORK = 'America/New_York';

let files = 0;
/** A game with a clock of its own, and the emails it sends. */
function game({ zone, timings }: { zone?: string; timings?: Partial<OwnerMailTimings> } = {}) {
  const path = join(dir, `${files++}.db`);
  const store = new Store(path, 21);
  const db = new DatabaseSync(path); // (to say when something happened)
  const mails: Mail[] = [];
  const g = {
    now: MONDAY,
    store,
    mails,
    owner: { to: ['owner@example.com'], zone } as { to: string[]; zone?: string },
    failing: false,
    /** Happens while an email is on its way. */
    meanwhile: () => {},
    sender: null as unknown as OwnerMail,
    /** (A moment later, everything before it is in the past.) */
    start: () => {
      const mailer = async (m: Mail) => {
        g.meanwhile();
        if (g.failing) throw new Error('no connection');
        mails.push(m);
      };
      g.sender = new OwnerMail(store, mailer, () => g.owner, timings, () => g.now);
      g.now += 1000;
    },
    tick: async () => {
      await g.sender.tick();
      return mails.splice(0);
    },
    /** Every half hour for a while: the emails with when they went out. */
    run: async (ms: number) => {
      const sent: { at: string; mail: Mail }[] = [];
      for (const end = g.now + ms; g.now < end; ) {
        g.now += HOUR / 2;
        for (const mail of await g.tick()) sent.push({ at: new Date(g.now).toISOString().slice(0, 16), mail });
      }
      return sent;
    },
    join: (username: string, team: Team = 'blue') => {
      const p = store.createPlayer(username, null);
      store.setTeam(p.id, team);
      db.prepare('UPDATE players SET created_at = ? WHERE id = ?').run(g.now, p.id);
      return p.id;
    },
    draw: (id: number, painted: number) => void store.recordProgress(id, { painted }),
    report: (id: number, by: number, reason: ReportReason = 'name', note = '') => {
      store.report(id, by, reason, note);
      db.prepare('UPDATE reports SET created_at = ? WHERE player_id = ? AND reporter_id = ?').run(g.now, id, by);
    },
    close: () => (db.close(), store.close()),
  };
  games.push(g);
  return g;
}
const games: { close(): void }[] = [];
after(() => games.forEach((g) => g.close()));
/** The email as the owner sees it: tags out, and no zero-width spaces. */
const seen = (m: Omit<Mail, 'to'>) => m.html.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\u200b/g, '').replace(/\s+/g, ' ');
const plain = (m: Omit<Mail, 'to'>) => m.text.replace(/\u200b/g, '');

test('the week is summed up on Monday morning, where the owner is', async () => {
  const g = game({ zone: NEW_YORK });
  const old = g.join('Early', 'red');
  g.draw(old, 5000);
  g.now += 1000;
  g.start();
  assert.deepEqual(await g.tick(), [], 'nothing to say about a week that just began');
  g.now += DAY;
  const [sam, ann] = [g.join('sam.park', 'yellow'), g.join('Ann', 'green')];
  g.join('Idle', 'red');
  g.draw(sam, 1200);
  g.draw(ann, 3400);
  g.draw(old, 100);
  g.store.paintCells([{ x: 1, y: 1 }, { x: 2, y: 1 }], 'green', ann);
  g.store.paintCells([{ x: 5, y: 1 }], 'red', old);
  const [{ at, mail }, ...more] = await g.run(6 * DAY);
  assert.equal(at, '2027-01-04T14:00', '9 AM in New York');
  assert.equal(more.length, 0, 'once');
  assert.equal(mail.to, 'owner@example.com');
  assert.equal(mail.subject, 'paper.irl this week: 3 new players, 4,700 pixels drawn');
  assert.equal(
    plain(mail),
    `Dec 28 to Jan 4

New players: 3 (4 in all)
Players who drew: 3
Pixels drawn: 4,700

How far new players got
Got a team: 3
Drew 10 pixels or more: 2
Closed a loop: 0
Signed in: 0
Came back on another day: 0

Who joined
sam.park (Yellow), Ann (Green), Idle (Red)

Who drew the most
1. Ann (Green): 3,400 pixels
2. sam.park (Yellow): 1,200 pixels
3. Early (Red): 100 pixels

Pixels each team holds now
Red: 1
Blue: 0
Green: 2
Yellow: 0

You get this on Mondays because your account looks after paper.irl.

— paper.irl`,
  );
  const html = seen(mail);
  for (const said of ['Joined 3 4 in all', 'Drew 3 of 4 players', 'Pixels drawn 4,700', '1 Ann (Green) 3,400', 'Red 1 Blue 0 Green 2 Yellow 0']) assert.ok(html.includes(said), `${said}: ${html}`);
  assert.doesNotMatch(mail.html, /week before|undefined|NaN/);

  // The next one is about the week after, and compares the two.
  g.draw(ann, 50);
  const [next, ...others] = await g.run(7 * DAY);
  assert.equal(next.at, '2027-01-11T14:00');
  assert.equal(others.length, 0);
  assert.equal(next.mail.subject, 'paper.irl this week: no new players, 50 pixels drawn');
  assert.match(next.mail.text, /Pixels drawn: 50 \(4,700 the week before\)/);
  assert.ok(seen(next.mail).includes('4,700 the week before'));
  assert.doesNotMatch(next.mail.text, /Who joined/);
  // Also when nothing happens at all.
  const [quiet] = await g.run(7 * DAY);
  assert.equal(quiet.mail.subject, 'paper.irl this week: no new players, nothing drawn');
  assert.doesNotMatch(quiet.mail.text, /Who (joined|drew the most)/);
});

test('it keeps to 9 AM when the clocks change, and to the afternoon in UTC when the place is unknown', async () => {
  const g = game({ zone: NEW_YORK });
  g.now = Date.UTC(2027, 2, 9);
  g.start();
  const times = (await g.run(14 * DAY)).map((m) => m.at);
  assert.deepEqual(times, ['2027-03-15T13:00', '2027-03-22T13:00'], '(the clocks went forward on the 14th)');
  const u = game();
  u.start();
  assert.deepEqual((await u.run(14 * DAY)).map((m) => m.at), ['2027-01-04T14:00', '2027-01-11T14:00']);
});

test('a first week of a few hours waits for the next Monday, and a trip on a Monday sends nothing twice', async () => {
  // Started on a Sunday evening.
  const g = game({ zone: NEW_YORK });
  g.now = Date.UTC(2027, 0, 3, 23);
  g.start();
  g.draw(g.join('Ann'), 10);
  const sent = await g.run(15 * DAY);
  assert.deepEqual(sent.map((m) => m.at), ['2027-01-11T14:00', '2027-01-18T14:00']);
  assert.equal(sent[0].mail.subject, 'paper.irl this week: 1 new player, 10 pixels drawn');
  // To Los Angeles, right after the summary: 9 AM comes again.
  g.owner.zone = 'America/Los_Angeles';
  assert.deepEqual((await g.run(8 * DAY)).map((m) => m.at), ['2027-01-25T17:00']);
  // And to Tokyo, where Monday is over sooner.
  g.owner.zone = 'Asia/Tokyo';
  assert.deepEqual((await g.run(7 * DAY)).map((m) => m.at), ['2027-02-01T00:00']);
});

test('nothing is lost when the server is off, email fails, or it starts again', async () => {
  const g = game({ zone: NEW_YORK });
  g.start();
  const ann = g.join('Ann');
  g.draw(ann, 70);
  // Off all Monday; on again on Tuesday.
  g.now = Date.UTC(2027, 0, 5, 20);
  g.start();
  g.failing = true;
  const said: string[] = [];
  const { warn } = console;
  console.warn = (line: string) => void said.push(line);
  try {
    assert.deepEqual(await g.tick(), []);
    g.now += 60_000;
    assert.deepEqual(await g.tick(), [], 'not tried again at once');
    assert.deepEqual(said, ['[mail] could not send the weekly summary: no connection']);
  } finally {
    console.warn = warn;
  }
  g.failing = false;
  g.now += 10 * 60_000;
  const [late] = await g.tick();
  assert.equal(late.subject, 'paper.irl this week: 1 new player, 70 pixels drawn', 'it comes late, but it comes');
  assert.match(late.text, /^Dec 28 to Jan 5/);
  g.start();
  assert.deepEqual(await g.tick(), [], 'a restart repeats nothing');
  g.draw(ann, 5);
  assert.deepEqual((await g.run(6 * DAY)).map((m) => [m.at, m.mail.subject]), [['2027-01-11T14:11', 'paper.irl this week: no new players, 5 pixels drawn']]);
  // After weeks off, it says since when.
  g.now += 20 * DAY;
  assert.equal((await g.tick())[0].subject, 'paper.irl since Jan 11: no new players, nothing drawn');
});

test('an account deleted during the week, and an email on its way, upset nothing', async () => {
  const g = game({ zone: NEW_YORK });
  const [ann, gone] = [g.join('Ann'), g.join('Gone')];
  g.draw(gone, 500);
  g.now += 1000;
  g.start();
  g.draw(gone, 100);
  g.draw(ann, 40);
  g.now += 2 * DAY;
  g.join('Short');
  g.store.deletePlayer(gone);
  g.store.deletePlayer(g.store.playerByName('Short')!.id);
  g.now = Date.UTC(2027, 0, 4, 14);
  // Checked again while it is being sent: once is enough. What is drawn meanwhile counts next week.
  let again: Promise<void> | undefined;
  g.meanwhile = () => {
    g.meanwhile = () => {};
    g.draw(ann, 7);
    again = g.sender.tick();
  };
  const [mail, ...more] = await g.tick();
  await again;
  assert.deepEqual([more.length, g.mails.length], [0, 0]);
  assert.equal(mail.subject, 'paper.irl this week: no new players, 40 pixels drawn');
  assert.deepEqual((await g.run(7 * DAY)).map((m) => m.mail.subject), ['paper.irl this week: no new players, 7 pixels drawn']);
});

test('a report is told right away, with who, why and by whom', async () => {
  const g = game({ zone: NEW_YORK });
  const [bad, ann, sam] = [g.join('B4d_name', 'red'), g.join('Ann'), g.join('sam.park')];
  g.report(bad, ann);
  g.now += 1000;
  g.start();
  assert.deepEqual(await g.tick(), [], 'one from before is known already');
  g.now += HOUR;
  g.report(bad, sam, 'cheating', 'Draws <b>everywhere</b>\nsee evil.example/x');
  const [mail, ...more] = await g.tick();
  assert.equal(more.length, 0);
  assert.equal(mail.subject, 'B4d_name was reported on paper.irl for cheating');
  assert.match(plain(mail), /^B4d_name \(Team Red\) was reported for cheating\.\n“Draws <b>everywhere<\/b> see evil\.example\/x”\nReported by sam\.park, Dec 28, 2:00 PM EST\n/);
  assert.ok(seen(mail).includes('“Draws <b>everywhere</b> see evil.example/x”'), 'what players type is text');
  assert.doesNotMatch(mail.html + mail.text, /evil\.example\/x/, 'and nothing in it can be tapped');
  assert.ok(seen(mail).includes('Reported by sam.park, Dec 28, 2:00 PM EST'));
  assert.ok(seen(mail).includes('open paper.irl on your phone'));
  assert.deepEqual(await g.tick(), [], 'once');
  // Reported again by the same player: told again.
  g.now += HOUR;
  g.report(bad, sam, 'other');
  assert.equal((await g.tick())[0].subject, 'B4d_name was reported on paper.irl');
  // The summary says there is something to look at, until there isn't.
  const [week] = await g.run(7 * DAY);
  assert.match(week.mail.text, /There are reports about 1 player to look at/);
  g.store.dismissReports(bad);
  assert.doesNotMatch((await g.run(7 * DAY))[0].mail.text, /reports about/);
});

test('many reports come in few emails, and one that fails comes later', async () => {
  const g = game({ timings: { reports: 2 } });
  const [bad, ...others] = ['bad', ...Array.from({ length: 30 }, (_, i) => `friend${i}`)].map((n) => g.join(n));
  g.start();
  const minute = async () => ((g.now += 60_000), await g.tick());
  for (const i of [0, 1]) {
    g.report(bad, others[i]);
    assert.equal((await minute()).length, 1);
  }
  for (const i of [2, 3, 4]) {
    g.report(bad, others[i]);
    assert.deepEqual(await minute(), [], 'enough for now');
  }
  g.now += 6 * HOUR;
  const [three] = await minute();
  assert.equal(three.subject, '3 new reports on paper.irl');
  assert.deepEqual([...plain(three).matchAll(/Reported by (\w+)/g)].map((m) => m[1]), ['friend2', 'friend3', 'friend4']);
  g.failing = true;
  const { warn } = console;
  console.warn = () => {};
  g.now += 12 * HOUR;
  for (const id of others) (g.report(bad, id), (g.now += 1000));
  assert.deepEqual(await minute(), []);
  console.warn = warn;
  g.failing = false;
  assert.deepEqual(await minute(), []);
  g.now += 10 * 60_000;
  const [all] = await minute();
  assert.equal(all.subject, '30 new reports on paper.irl');
  assert.match(plain(all), /Reported by friend19[^]*And 10 more reports\./);
  assert.doesNotMatch(plain(all), /friend20/);
  assert.deepEqual(await minute(), []);
});

test('without an address, it waits for one', async () => {
  const g = game();
  g.owner.to = [];
  g.start();
  g.report(g.join('bad'), g.join('Ann'));
  g.now += 8 * DAY;
  assert.deepEqual(await g.tick(), []);
  g.owner.to = ['one@example.com', 'two@example.com'];
  const mails = await g.tick();
  assert.deepEqual(mails.map((m) => m.to), ['one@example.com', 'two@example.com', 'one@example.com', 'two@example.com']);
  assert.match(mails[0].subject, /bad was reported/);
  assert.match(mails[2].subject, /2 new players/);
});

test('how far new players got: each step counted, next to the week before', async () => {
  const g = game({ zone: NEW_YORK });
  g.join('Early', 'red');
  g.now += 1000;
  g.start();
  g.now += HOUR;
  const { store } = g;
  store.setState(OPENED, 9);
  const today = 20_815;
  const [ann, ben, cat, dan] = ['Ann', 'Ben', 'Cat', 'Dan'].map((name) => g.join(name));
  g.join('Eve');
  for (const [id, painted, loops, days] of [[ann, 300, 2, 3], [ben, 10, 1, 1], [cat, 9, 0, 1], [dan, 50, 0, 2]]) {
    store.recordProgress(id, { painted, loops });
    for (let d = 0; d < days; d++) store.recordProgress(id, {}, today + d);
  }
  store.setPasswordHash(ann, 'x');
  store.addLogin('google', 'g1', ben);
  store.setEmail(dan, 'dan@example.com');
  // Two more open it while the email is on its way: they count for the next week.
  g.meanwhile = () => {
    store.setState(OPENED, store.state(OPENED)! + 2);
    g.meanwhile = () => {};
  };
  const [{ mail }] = await g.run(6.9 * DAY);
  const steps = (m: Mail) => plain(m).match(/How far new players got\n([^]*?)\n\n/)?.[1].split('\n');
  assert.deepEqual(steps(mail), [
    'Opened the app: 9',
    'Got a team: 5',
    'Drew 10 pixels or more: 3',
    'Closed a loop: 2',
    'Signed in: 3',
    'Came back on another day: 2',
    'The first line counts phones with version 1.5 of the app or newer.',
  ]);
  assert.ok(seen(mail).includes('Opened the app 9 Got a team 5 Drew 10 pixels or more 3 Closed a loop 2 Signed in 3 Came back on another day 2'), seen(mail));
  assert.equal(store.state(OPENED), 2);

  g.draw(g.join('Fay'), 12);
  const [{ mail: next }] = await g.run(7 * DAY);
  assert.deepEqual(steps(next)!.slice(0, 5), [
    'Opened the app: 2 (9 the week before)',
    'Got a team: 1 (5 the week before)',
    'Drew 10 pixels or more: 1 (3 the week before)',
    'Closed a loop: 0 (2 the week before)',
    'Signed in: 0 (3 the week before)',
  ]);
  assert.ok(seen(next).includes('this week before Opened the app 2 9 Got a team 1 5'), seen(next));
  // Nobody new at all: nothing about it.
  const [{ mail: quiet }] = await g.run(7 * DAY);
  assert.doesNotMatch(plain(quiet), /How far/);
});

test('long lists are cut short', () => {
  const people = Array.from({ length: 100 }, (_, i) => ({ username: `p${i}`, team: 'blue' as const, n: 200 - i }));
  const mail = weekMail({ from: MONDAY, to: MONDAY + 7 * DAY, joined: people, steps: { opened: 0, joined: 100, drew: 40, looped: 1, saved: 90, back: 0 }, stepsBefore: null, players: 1000, drew: people, drawn: 15_050, before: 1, teams: { red: 0, blue: 12_345, green: 1, yellow: 0 }, reported: 2 });
  assert.match(plain(mail), /p39 \(Blue\), and 60 more\n/);
  assert.match(plain(mail), /5\. p4 \(Blue\): 196 pixels\n\nPixels each/);
  assert.match(mail.html, /width:100%;[^>]*#1e6fe5/i);
  assert.match(mail.html, /width:1%;[^>]*#2e9d48/i);
  assert.match(mail.text, /reports about 2 players/);
  assert.ok(mail.html.length < 20_000 && reportsMail(people.map((p, id) => ({ id, player: p.username, team: p.team, reporter: 'x', reason: 'other', note: 'y'.repeat(300), at: MONDAY }))).html.length < 60_000);
});

test('they go to the confirmed email of whoever looks after the game, or else to its contact address', async () => {
  const mails: Mail[] = [];
  const opts: AppOptions = {
    port: 0, dbPath: join(dir, 'app.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120,
    devLocationAllowed: false, localTools: false, nearbyRadius: 1024, hoodProvider: null,
    admins: ['Boss'], contactEmail: 'hello@example.com', mailer: async (m) => void mails.push(m), ownerEmails: true,
  };
  const app = createApp(opts);
  const url = `http://localhost:${await app.listen()}`;
  const post = async (path: string, body: object, token?: string) => {
    const headers = { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) };
    const r = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as any };
  };
  try {
    const [boss, ann] = await Promise.all(['Boss', 'Ann', 'Bad'].map(async (username) => (await post('/api/register', { username, password: 'secret123' })).body));
    await app.sendOwnerMail();
    assert.equal(mails.length, 0);
    assert.equal(app.ownerMailTo(), 'contact');
    assert.equal((await post('/api/report', { username: 'Bad', reason: 'name' }, ann.token)).status, 200);
    await app.sendOwnerMail();
    assert.deepEqual(mails.splice(0).map((m) => [m.to, m.subject]), [['hello@example.com', 'Bad was reported on paper.irl for an offensive username']]);
    // An address counts once it's confirmed.
    app.store.setEmail(app.store.playerByName('Boss')!.id, 'boss@example.com');
    assert.equal(app.ownerMailTo(), 'account');
    assert.equal((await post('/api/report', { username: 'Bad', reason: 'other', note: 'Rude' }, boss.token)).status, 200);
    await app.sendOwnerMail();
    assert.deepEqual(mails.splice(0).map((m) => [m.to, m.subject]), [['boss@example.com', 'Bad was reported on paper.irl']]);
    assert.match(await (await fetch(`${url}/privacy`)).text(), /who also gets an email about it/);
    // They still go there once the owner has another username.
    assert.equal((await post('/api/account/username', { username: 'Chief' }, boss.token)).status, 200);
    assert.equal(app.ownerMailTo(), 'account');
    assert.equal((await post('/api/report', { username: 'Bad', reason: 'other', note: 'Again' }, ann.token)).status, 200);
    await app.sendOwnerMail();
    assert.deepEqual(mails.splice(0).map((m) => m.to), ['boss@example.com']);
  } finally {
    await app.close();
  }
  // Without email, or turned off, there are none.
  for (const [i, more] of [{ mailer: undefined }, { ownerEmails: false }].entries()) {
    const off = createApp({ ...opts, dbPath: join(dir, `off${i}.db`), ...more });
    await off.listen();
    try {
      assert.equal(off.ownerMailTo(), null);
      await off.sendOwnerMail();
    } finally {
      await off.close();
    }
  }
  assert.equal(mails.length, 0);
});
