import { after, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, type AppOptions } from '../server/app.js';
import { Store } from '../server/db.js';
import { resendMailer, type Mail } from '../server/mail.js';
import { NEWS, type News } from '../server/news.js';
import { newsMail, NewsMail, PICTURES, SQUARES, type NewsTimings, type Square } from '../server/newsMail.js';
import { SITE_FILES } from '../server/site.js';

// News for all players, by email: who gets it, once each, and how they stop it.
const dir = mkdtempSync(join(tmpdir(), 'paperirl-news-'));
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.UTC(2027, 0, 2, 15);
const SITE = 'https://example.com';

const news = (more: Partial<News> = {}): News => ({
  id: 'version-9',
  to: 'everyone',
  until: '2027-01-10',
  subject: 'paper.irl 9 is out',
  preview: 'Bigger & faster.',
  title: 'What’s new in 9',
  intro: 'a new version is on the App Store.',
  body: [
    [
      { square: 'name', title: 'Draw <faster>', text: 'Twice as fast.' },
      { square: 'bell', title: 'Bigger loops', text: 'As big as you like.' },
    ],
    'See you outside!',
  ],
  button: { text: 'Update paper.irl', url: 'https://apps.apple.com/app/id1' },
  ...more,
});
/** The addresses of the pictures in an email. */
const pictures = (html: string) => [...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);

const logs: string[] = [];
for (const kind of ['log', 'warn'] as const) mock.method(console, kind, (line: string) => void logs.push(String(line)));
beforeEach(() => void logs.splice(0));

let files = 0;
const games: Store[] = [];
after(() => games.forEach((s) => s.close()));
/** A game with a clock of its own, and the emails it sends. */
function game(items: News[], timings: Partial<NewsTimings> = {}) {
  const store = new Store(join(dir, `${files++}.db`), 21);
  games.push(store);
  const g = {
    now: START,
    store,
    mails: [] as Mail[],
    owners: [] as number[],
    /** What goes wrong with an email, if anything. */
    problem: (_: Mail): Error | void => {},
    sender: null as unknown as NewsMail,
    start: () => {
      const mailer = async (m: Mail) => {
        const e = g.problem(m);
        if (e) throw e;
        g.mails.push(m);
      };
      g.sender = new NewsMail(store, mailer, items, SITE, () => g.owners.map((id) => ({ id })), { gapMs: 0, ...timings }, () => g.now);
    },
    /** Who gets an email now. */
    tick: async () => {
      await g.sender.tick();
      return g.mails.splice(0).map((m) => m.to);
    },
    join: (username: string, email?: string) => {
      const { id } = store.createPlayer(username, null);
      if (email) store.setEmail(id, email);
      return id;
    },
  };
  g.start();
  return g;
}
const refusal = (status: number) => Object.assign(new Error(`Resend: HTTP ${status} no such place: someone@example.com`), { status });
const visible = (s: string) => s.replace(/\u200b/g, '');

test('everyone with a confirmed email gets the news, once', async () => {
  const g = game([news()]);
  g.join('sam.park', 'sam@example.com');
  g.join('NoEmail');
  g.join('Ann', 'ann@example.com');
  await g.sender.tick();
  const [sam, ann, ...more] = g.mails.splice(0);
  assert.deepEqual([sam.to, ann.to, more.length], ['sam@example.com', 'ann@example.com', 0]);
  assert.deepEqual(logs, ['[news] version-9: sending it to 2 players', '[news] version-9: done, sent to 2 players']);

  const stop = visible(sam.text).match(/https:\/\/example\.com\/stop-emails\/[\w-]{32}$/)![0];
  assert.equal(sam.subject, 'paper.irl 9 is out');
  assert.equal(
    visible(sam.text),
    `What’s new in 9

Hi sam.park, a new version is on the App Store.

• Draw <faster>: Twice as fast.
• Bigger loops: As big as you like.

See you outside!

Update paper.irl: https://apps.apple.com/app/id1

— paper.irl

You get news about paper.irl because this address is on your account, sam.park.
Stop these emails: ${stop}`,
  );
  assert.ok(sam.html.includes('href="https://apps.apple.com/app/id1"') && sam.html.includes(`href="${stop}"`));
  // (Mail apps would make a link of a name with a dot in it.)
  assert.doesNotMatch(sam.html + sam.text, /sam\.park/);
  // The mail app's own Unsubscribe button, and what keeps an email from going out twice.
  assert.deepEqual(sam.headers, { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  assert.notEqual(ann.headers!['List-Unsubscribe'], sam.headers!['List-Unsubscribe'], 'a link of their own');
  assert.equal(sam.key, 'news/everyone/version-9/1');
  assert.equal(ann.key, 'news/everyone/version-9/3');

  // Not again: not later, not after a restart, and not to who joins (or adds an email) from now on.
  g.join('Late', 'late@example.com');
  assert.deepEqual(await g.tick(), []);
  g.start();
  g.now += DAY;
  assert.deepEqual(await g.tick(), []);
});

test('the email looks like the app, and says everything without its pictures too', () => {
  const mail = (more: Partial<News> = {}, team: 'red' | 'yellow' = 'red') =>
    newsMail(news(more), { username: 'maple_fox', team, email: 'maple@example.com' }, SITE, `${SITE}/stop-emails/x`).html;
  const full = mail({ picture: { file: '9.jpg', shows: 'A “9” on the map.' }, after: 'It may be there already.', note: 'The first one.' });
  // The logo, the picture and the squares come from the website.
  assert.deepEqual(pictures(full), ['logo.png', '9.jpg', 'name.png', 'bell.png'].map((file) => `${SITE}/email/${file}`));
  // What they show is said in words, or stands next to them.
  assert.equal(full.match(/<img /g)!.length, full.match(/<img [^>]* alt="/g)!.length);
  assert.match(full, /<a href="https:\/\/apps\.apple\.com\/app\/id1"[^>]*><img [^>]* alt="A “9” on the map\."/, 'tapping the picture does what the button does');
  // (Without its tags. What mail apps show in their list of emails comes first.)
  const words = (html: string) => html.replace(/^[^]*<body[^>]*>/, '').replace(/<!--[^]*?-->|(?:&#847;&zwnj;&nbsp;)+/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(
    words(full),
    'Bigger &#38; faster. paper.irl M What’s new in 9 Hi maple_fox, a new version is on the App Store. ' +
      'Draw &#60;faster&#62; Twice as fast. Bigger loops As big as you like. See you outside! Update paper.irl It may be there already. ' +
      'The first one. You get news about paper.irl because this address is on your account, maple_fox. Stop these emails',
  );
  // Their own square is the color of their team, as in the app.
  assert.match(full, /background:#e53935;[^"]*color:#fff">M</);
  assert.match(mail({}, 'yellow'), /background:#f2c200;[^"]*color:#3a2e00">M</);
  // News of a few words, like when the game was down.
  const short = mail({ body: [], button: undefined });
  assert.deepEqual(pictures(short), [`${SITE}/email/logo.png`]);
  assert.match(words(short), /App Store\. You get news/);
  assert.doesNotMatch(short, /undefined|<p[^>]*><\/p>/);
});

test('without a connection it waits, and a restart goes on with whoever is left', async () => {
  const g = game([news(), news({ id: 'more-news' })]);
  for (const name of ['Ann', 'Bob', 'Cat']) g.join(name, `${name}@example.com`);
  const tried: string[] = [];
  g.problem = (m) => (tried.push(m.key!), m.to === 'Bob@example.com' ? new Error('fetch failed') : undefined);
  assert.deepEqual(await g.tick(), ['Ann@example.com']);
  assert.match(logs.at(-1)!, /could not send one: fetch failed/);
  g.now += 9 * MINUTE;
  assert.deepEqual(await g.tick(), []);
  assert.equal(tried.length, 2, 'not tried again yet');
  // (However long that lasts: nobody is left out for it.)
  for (let i = 0; i < 5; i++) {
    g.now += 10 * MINUTE;
    assert.deepEqual(await g.tick(), []);
  }
  assert.equal(tried.length, 7);
  g.problem = (m) => void tried.push(m.key!);
  g.start();
  // The next news comes after it.
  assert.deepEqual(await g.tick(), ['Bob', 'Cat', 'Ann', 'Bob', 'Cat'].map((name) => `${name}@example.com`));
  assert.equal(new Set(tried.slice(1, 8)).size, 1, 'the same email each time');
  assert.equal(logs.at(-1), '[news] more-news: done, sent to 3 players');
});

test('an address that is refused is left out in the end, and never logged', async () => {
  const g = game([news()]);
  for (const name of ['Ann', 'Bob', 'Cat']) g.join(name, `${name}@example.com`);
  // Not when it is the key or the limits at Resend that are the problem.
  for (const status of [401, 403, 429, 500]) {
    g.problem = (m) => (m.to === 'Bob@example.com' ? refusal(status) : undefined);
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(await g.tick(), status === 401 && !i ? ['Ann@example.com'] : [], `${status}`);
      g.now += 10 * MINUTE;
    }
  }
  g.problem = (m) => (m.to === 'Bob@example.com' ? refusal(422) : undefined);
  assert.deepEqual(await g.tick(), []);
  g.now += 10 * MINUTE;
  assert.deepEqual(await g.tick(), []);
  g.now += 10 * MINUTE;
  assert.deepEqual(await g.tick(), ['Cat@example.com']);
  assert.match(logs.at(-2)!, /left a player out, as their address was refused 3 times/);
  assert.equal(logs.at(-1), '[news] version-9: done, sent to 2 players');
  assert.doesNotMatch(logs.join('\n'), /@/);
});

test('no more than its share of a day’s emails, and the rest on the days after', async () => {
  const g = game([news()], { perDay: 2 });
  for (const name of ['a', 'b', 'c', 'd', 'e']) g.join(`${name}${name}${name}`, `${name}@example.com`);
  assert.deepEqual(await g.tick(), ['a@example.com', 'b@example.com']);
  assert.match(logs.at(-1)!, /sent to 2 players so far, and the rest get it tomorrow/);
  const said = logs.length;
  g.now += 8 * 60 * MINUTE; // (23:00)
  assert.deepEqual(await g.tick(), []);
  assert.equal(logs.length, said, 'said once');
  g.start();
  assert.deepEqual(await g.tick(), [], 'a restart doesn’t begin a new day');
  g.now += 60 * MINUTE; // (midnight)
  assert.deepEqual(await g.tick(), ['c@example.com', 'd@example.com']);
  g.now += DAY;
  assert.deepEqual(await g.tick(), ['e@example.com']);
  assert.equal(logs.at(-1), '[news] version-9: done, sent to 5 players');
});

test('to try it out it goes to the owner alone, and to everyone after that', async () => {
  const items = [news({ to: 'owner' })];
  const g = game(items);
  g.join('Ann', 'ann@example.com');
  g.owners = [g.join('Boss', 'boss@example.com'), g.join('Helper')];
  g.join('Cat', 'cat@example.com');
  assert.deepEqual(await g.tick(), ['boss@example.com']);
  assert.deepEqual(await g.tick(), []);
  assert.deepEqual(logs, ['[news] version-9: sending it to whoever looks after the game', '[news] version-9: done, sent to 1 player']);
  items[0] = news();
  g.start();
  assert.deepEqual(await g.tick(), ['ann@example.com', 'boss@example.com', 'cat@example.com']);
});

test('old news stays where it is', async () => {
  const g = game([news({ until: '2027-01-01' }), news({ id: 'today', until: '2027-01-02' })]);
  g.join('Ann', 'ann@example.com');
  g.now = Date.UTC(2027, 0, 2, 23, 59);
  assert.deepEqual(await g.tick(), ['ann@example.com'], 'the last day counts');
  assert.deepEqual(logs, ['[news] today: sending it to 1 player', '[news] today: done, sent to 1 player']);
});

test('who stops it, removes their email or leaves meanwhile doesn’t get it', async () => {
  const g = game([news(), news({ id: 'more-news' })]);
  const [ann, bob, cat, dan] = ['Ann', 'Bob', 'Cat', 'Dan'].map((name) => g.join(name, `${name}@example.com`));
  g.join('Eve', 'eve@example.com');
  g.problem = (m) => {
    if (m.to !== 'Ann@example.com' || m.key !== `news/everyone/version-9/${ann}`) return;
    // While Ann's is on its way…
    assert.ok(g.store.stopNews(g.store.newsLink(bob), true));
    g.store.removeEmail(cat);
    g.store.deletePlayer(dan);
  };
  assert.deepEqual(await g.tick(), ['Ann@example.com', 'eve@example.com', 'Ann@example.com', 'eve@example.com']);
  assert.equal(g.store.newsReaders(), 2);
  // It stays stopped with another address, and comes again when they want it.
  g.store.setEmail(bob, 'bob2@example.com');
  assert.equal(g.store.newsReaders(), 2);
  g.store.stopNews(g.store.newsLink(bob), false);
  assert.equal(g.store.newsReaders(), 3);
});

test('stopping while the server closes sends nothing more, and nothing twice', async () => {
  const g = game([news()]);
  for (const name of ['Ann', 'Bob']) g.join(name, `${name}@example.com`);
  g.problem = () => g.sender.close();
  assert.deepEqual(await g.tick(), ['Ann@example.com']);
  g.problem = () => {};
  g.start();
  await g.sender.tick();
  // (Ann's again, as it wasn't noted: with the same key, Resend sends it only once.)
  assert.deepEqual(g.mails.map((m) => m.key), ['news/everyone/version-9/1', 'news/everyone/version-9/2']);
});

test('the link in the email stops it, only when its button is used', async () => {
  const mails: Mail[] = [];
  const items = [news()];
  const opts: AppOptions = {
    port: 0, dbPath: join(dir, 'app.db'), gridLevel: 21, maxAccuracyMeters: 150, relaxedAccuracyMeters: 5000, maxSpeedMps: 120,
    devLocationAllowed: false, localTools: false, nearbyRadius: 1024, hoodProvider: null, now: () => START,
    contactEmail: 'hello@example.com', mailer: async (m) => void mails.push(m), publicUrl: SITE, news: items, newsTimings: { gapMs: 0 },
  };
  /** The email someone gets who signs up with an address. */
  const signUp = async (at: string, username: string) => {
    mails.length = 0;
    const r = await fetch(`${at}/api/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: 'secret123', email: `${username}@example.com` }),
    });
    assert.equal(r.status, 200);
    assert.deepEqual(mails.map((m) => m.subject), ['Confirm your email for paper.irl']);
    return mails[0];
  };
  const app = createApp(opts);
  const url = `http://localhost:${await app.listen()}`;
  try {
    const ann = app.store.createPlayer('Ann', null);
    app.store.setEmail(ann.id, 'ann@example.com');
    assert.equal(app.newsReaders(), 1);
    await app.sendNews();
    assert.equal(mails.length, 1);
    // Its pictures are on the website, for mail apps to fetch.
    for (const src of pictures(mails[0].html)) {
      const r = await fetch(src.replace(SITE, url));
      assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'image/png'], src);
      await r.arrayBuffer();
    }
    const path = mails[0].headers!['List-Unsubscribe'].slice(1, -1).replace(SITE, '');
    const visit = async (to: string, init?: RequestInit) => {
      const r = await fetch(url + to, { redirect: 'manual', ...init });
      return { status: r.status, html: await r.text() };
    };
    // Opening it only asks (virus scanners open links too).
    const page = await visit(path);
    assert.equal(page.status, 200);
    assert.match(page.html, /Stop news by email\?/);
    assert.match(page.html, /<form method="post" action="\?"><button>Stop these emails<\/button>/);
    assert.match(page.html, /noindex/);
    assert.equal(app.newsReaders(), 1);
    // The page's button.
    const done = await visit(`${path}?`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.equal(done.status, 200);
    assert.match(done.html, /You won’t get news by email any more/);
    assert.equal(app.newsReaders(), 0);
    assert.match((await visit(path)).html, /You won’t get news by email any more/, 'opened again');
    // Changed their mind.
    const again = await visit(`${path}?again`, { method: 'POST' });
    assert.match(again.html, /You’ll get news by email again/);
    assert.equal(app.newsReaders(), 1);
    // The mail app's own button.
    const oneClick = await visit(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    assert.equal(oneClick.status, 200);
    assert.equal(app.newsReaders(), 0);
    items.push(news({ id: 'more-news' }));
    await app.sendNews();
    assert.equal(mails.length, 1, 'nothing more for Ann');
    // Other emails still come.
    const forgot = await fetch(`${url}/api/password/forgot`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"login":"Ann"}' });
    assert.equal(forgot.status, 200);
    assert.equal(mails.at(-1)!.subject, 'Reset your paper.irl password');

    // A link that isn't anyone's.
    for (const init of [{}, { method: 'POST' }]) {
      const none = await visit('/stop-emails/nobody', init);
      assert.equal(none.status, 404);
      assert.match(none.html, /This link doesn’t work/);
      assert.match(none.html, /mailto:hello@example\.com/);
    }
    app.store.deletePlayer(ann.id);
    assert.equal((await visit(path)).status, 404, 'their account is gone');
    // Whoever adds an email is told that news comes too.
    assert.match((await signUp(url, 'Bob')).text, /to reset your password if you forget it\.\n\nNow and then we also email news about the game/);
    assert.match(await (await fetch(`${url}/privacy`)).text(), /Now and then we also email you news/);
  } finally {
    await app.close();
  }
  // It takes email, and an address for the link: otherwise there is none, and the policy doesn't speak of it.
  for (const [i, more] of [{ mailer: null }, { publicUrl: undefined }, { news: undefined }].entries()) {
    const off = createApp({ ...opts, dbPath: join(dir, `off${i}.db`), ...more });
    const at = `http://localhost:${await off.listen()}`;
    try {
      assert.equal(off.newsReaders(), null);
      await off.sendNews();
      assert.doesNotMatch(await (await fetch(`${at}/privacy`)).text(), /Now and then we also email you news/);
      if ('news' in more) assert.doesNotMatch((await signUp(at, 'Bob')).text, /news/);
    } finally {
      await off.close();
    }
  }
});

test('Resend gets the email’s own headers and its key, and says why it takes none', async (t) => {
  let asked: RequestInit = {};
  let answer = new Response('{"id":"1"}');
  t.mock.method(globalThis, 'fetch', async (_: string, init: RequestInit) => ((asked = init), answer));
  const send = resendMailer('re_key', 'paper.irl <hello@example.com>');
  const mail = { to: 'ann@example.com', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' };
  await send({ ...mail, headers: { 'List-Unsubscribe': '<https://example.com/x>' }, key: 'news/1' });
  assert.equal((asked.headers as Record<string, string>)['idempotency-key'], 'news/1');
  assert.deepEqual(JSON.parse(asked.body as string), {
    from: 'paper.irl <hello@example.com>',
    ...mail,
    to: ['ann@example.com'],
    headers: { 'List-Unsubscribe': '<https://example.com/x>' },
  });
  // Emails without any are sent as before.
  await send(mail);
  assert.deepEqual(asked.headers, { authorization: 'Bearer re_key', 'content-type': 'application/json' });
  assert.deepEqual(Object.keys(JSON.parse(asked.body as string)), ['from', 'to', 'subject', 'text', 'html']);
  answer = new Response('{"name":"daily_quota_exceeded"}', { status: 429 });
  await assert.rejects(send(mail), (e: Error & { status?: number }) => e.status === 429 && /HTTP 429 .*daily_quota_exceeded/.test(e.message));
});

test('the news in news.ts can be sent as it is', () => {
  assert.equal(new Set(NEWS.map((n) => `${n.to} ${n.id}`)).size, NEWS.length, 'each has a name of its own');
  for (const n of NEWS) {
    assert.match(n.id, /^[a-z0-9][a-z0-9.-]{0,59}$/);
    assert.equal(new Date(n.until).toISOString().slice(0, 10), n.until, `${n.id}: until`);
    assert.ok(n.subject && n.subject.length <= 80, `${n.id}: a subject that fits`);
    assert.ok(n.preview && n.preview.length <= 140, `${n.id}: a line for the list of emails`);
    assert.match(n.intro, /^\p{Ll}/u, `${n.id}: the intro goes on after “Hi …,”`);
    assert.ok(n.title && n.body.every((part) => part.length), `${n.id}: something to say`);
    if (n.button) assert.match(n.button.url, /^https:\/\/\S+$/);
    // Its pictures are there, and don't take long to load.
    const { html } = newsMail(n, { username: 'maple_fox', team: 'green', email: 'maple@example.com' }, SITE, `${SITE}/stop-emails/x`);
    for (const src of pictures(html)) {
      assert.ok(src.startsWith(`${SITE}${PICTURES}/`));
      assert.ok(statSync(SITE_FILES + src.slice(SITE.length)).size < 200_000, src);
    }
    // (Gmail cuts off emails of more than about 100 KB.)
    assert.ok(html.length < 60_000);
  }
  for (const square of Object.keys(SQUARES) as Square[]) assert.ok(statSync(`${SITE_FILES}${PICTURES}/${square}.png`).size > 0);
});
