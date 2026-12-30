import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, type AppOptions } from '../server/app.js';
import { websiteFrom } from '../server/config.js';
import { qrSvg } from '../server/qr.js';
import { FRIEND_XP, INVITE_PIXELS } from '../shared/levels.js';
import { everyStore, invitationIn, inviterIn, joinLink } from '../shared/links.js';
import { TEAMS } from '../shared/protocol.js';

// The website: the live map to look at (playing takes the app), invitations, and a few pages.
const dir = mkdtempSync(join(tmpdir(), 'paperirl-website-'));
const built = join(dir, 'dist');
mkdirSync(join(built, 'assets'), { recursive: true });
// (What a build has, around what the tests look at: the game's own index.html.)
const INDEX = readFileSync(new URL('../client/index.html', import.meta.url), 'utf8');
writeFileSync(join(built, 'index.html'), INDEX);
writeFileSync(join(built, 'assets', 'index-abc.js'), 'console.log(1)');
const STORE = 'https://apps.apple.com/us/app/paper-irl/id6850892519';
const opts: AppOptions = {
  port: 0,
  dbPath: join(dir, 'website.db'),
  gridLevel: 21,
  maxAccuracyMeters: 150,
  relaxedAccuracyMeters: 5000,
  maxSpeedMps: 120,
  devLocationAllowed: false,
  localTools: false,
  nearbyRadius: 1024,
  hoodProvider: null,
  boardCacheMs: 0,
  contactEmail: 'help@paperirl.test',
  publicUrl: 'https://paperirl.test',
  appStoreUrl: STORE,
  appleTeamId: 'A1B2C3D4E5',
  admins: ['Boss'],
  staticDir: built,
  viewOnly: true,
};
let app: ReturnType<typeof createApp>;
let url = '';
before(async () => {
  app = createApp(opts);
  url = `http://localhost:${await app.listen()}`;
});
after(() => app.close());

const page = async (path: string, from = url) => {
  const r = await fetch(from + path);
  return { status: r.status, text: await r.text(), headers: r.headers };
};
const post = async (path: string, body: object, token?: string) => {
  const r = await fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as any };
};
/** Another server for a moment, with other settings. */
const elsewhere = async (more: Partial<AppOptions>, look: (from: string) => Promise<void>) => {
  const other = createApp({ ...opts, dbPath: join(dir, `${Math.random()}.db`), ...more });
  try {
    await look(`http://localhost:${await other.listen()}`);
  } finally {
    await other.close();
  }
};
/** What a page says about itself, as apps that show links read it. */
const about = (html: string) => {
  const head = html.slice(0, html.indexOf('</head>'));
  const text = (v?: string) => v?.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  const meta = (name: string) => {
    const all = [...head.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`, 'g'))];
    assert.ok(all.length < 2, `${name} is there once`);
    return text(all[0]?.[1]);
  };
  assert.equal(head.match(/<title>/g)?.length, 1, 'one title');
  return { title: text(head.match(/<title>([^<]*)<\/title>/)?.[1]), canonical: text(head.match(/<link rel="canonical" href="([^"]*)">/)?.[1]), meta };
};

test('the address is the game as something to look at', async () => {
  const { status, text, headers } = await page('/');
  assert.equal(status, 200);
  assert.equal(headers.get('cache-control'), 'no-cache');
  assert.match(text, /<head>\s*<meta name="paperirl-view-only" content="yes">/, 'the page is told so before its code runs');
  assert.match(text, /<div id="root"><\/div>/);
  assert.match(text, /<noscript>[^]*Four teams[^]*href="https:\/\/apps\.apple\.com\/app\/paper-irl\/id6850892519"[^]*<\/noscript>/);
  assert.equal((await page('/assets/index-abc.js')).headers.get('cache-control'), 'public, max-age=2592000, immutable');
  // Anything else isn't there, and says so.
  for (const path of ['/play', '/index.html', '/src/main.tsx', '/join', '/join/', '/join/a/b', '/site/preview.jpg']) {
    const nothing = await page(path);
    assert.equal(nothing.status, 404, path);
    assert.match(nothing.text, /There’s nothing at this address/, path);
  }
  assert.equal((await page('/assets/old.js')).status, 404);
  assert.equal((await page('/api/nothing')).status, 404);
  assert.equal((await page('/api/config')).status, 200);
});

test('links to it show what it is', async () => {
  const { title, canonical, meta } = about((await page('/')).text);
  assert.equal(title, 'paper.irl: color in the real world');
  assert.equal(meta('og:title'), title);
  assert.match(meta('description')!, /^Four teams are coloring in the real world\./);
  assert.equal(meta('og:description'), meta('description'));
  assert.equal(canonical, 'https://paperirl.test/');
  assert.equal(meta('og:url'), canonical);
  assert.equal(meta('og:site_name'), 'paper.irl');
  assert.equal(meta('twitter:card'), 'summary_large_image');
  assert.equal(meta('apple-itunes-app'), undefined, 'the map keeps the whole screen');
  assert.equal(meta('robots'), undefined);
  assert.match(meta('og:image')!, /^https:\/\/paperirl\.test\/preview\.jpg\?v=\d+$/);
  // The other pages have their own, and the same picture.
  for (const [path, name] of [['/privacy', 'Privacy policy'], ['/terms', 'Terms of use'], ['/support', 'Help']]) {
    const p = about((await page(path)).text);
    assert.equal(p.title, `${name} · paper.irl`);
    assert.equal(p.canonical, `https://paperirl.test${path}`);
    assert.equal(p.meta('og:image'), meta('og:image'));
    assert.notEqual(p.meta('description'), meta('description'));
    assert.equal(p.meta('apple-itunes-app'), 'app-id=6850892519');
  }
});

test('the pictures and icons are there, in the size the pages say', async () => {
  for (const name of ['preview', ...TEAMS.map((t) => `invite-${t}`)]) {
    const r = await fetch(`${url}/${name}.jpg?v=1`);
    assert.equal(r.status, 200, name);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.match(r.headers.get('cache-control')!, /max-age=86400/);
    const jpg = Buffer.from(await r.arrayBuffer());
    // (WhatsApp leaves out pictures of more than about 300 kB.)
    assert.ok(jpg.length > 50_000 && jpg.length < 300_000, `${name}: ${jpg.length} bytes`);
    // Its size is in the frame header (FF C0).
    const at = jpg.indexOf(Buffer.from([0xff, 0xc0]));
    assert.deepEqual([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)], [1200, 630], name);
  }
  for (const [name, type] of [['favicon.ico', 'image/vnd.microsoft.icon'], ['icon.svg', 'image/svg+xml'], ['apple-touch-icon.png', 'image/png']]) {
    const r = await fetch(`${url}/${name}`);
    assert.equal(r.status, 200, name);
    assert.match(r.headers.get('content-type')!, new RegExp(`^${type.replace('+', '\\+')}`));
    assert.ok((await page('/')).text.includes(`href="/${name}"`), name);
  }
});

test('a player has a page of their own to invite friends with', async () => {
  assert.equal((await post('/api/register', { username: 'Wren_7', password: 'secret123' })).status, 200);
  const wren = app.store.playerByName('Wren_7')!;
  const team = `Team ${wren.team[0].toUpperCase()}${wren.team.slice(1)}`;
  for (const typed of ['Wren_7', 'wren_7', 'WREN%5F7']) {
    const { status, text, headers } = await page(`/join/${typed}`);
    assert.equal(status, 200, typed);
    assert.equal(headers.get('cache-control'), 'no-cache');
    assert.ok(text.includes(`<h1>Wren_7 wants you on ${team}</h1>`), 'their name as they write it');
    const { title, canonical, meta } = about(text);
    assert.equal(title, `Wren_7 wants you on ${team}`);
    assert.equal(meta('og:title'), title);
    assert.ok(meta('og:description')!.includes(`You both get ${FRIEND_XP} XP`));
    assert.equal(meta('og:url'), 'https://paperirl.test/join/Wren_7');
    assert.match(meta('og:image')!, new RegExp(`^https://paperirl\\.test/invite-${wren.team}\\.jpg\\?v=`));
    assert.equal(meta('robots'), 'noindex', 'not for search engines');
    assert.equal(canonical, undefined);
    assert.equal(meta('apple-itunes-app'), 'app-id=6850892519, app-argument=https://paperirl.test/join/Wren_7', 'the banner opens the app with it');
    // The button to the App Store copies the invitation, for the app to paste.
    assert.ok(text.includes('var link = "https://paperirl.test/join/Wren_7"'));
    // How to end up on their team, and where to get the app.
    assert.match(text, /<b>Invited by a friend\?<\/b>[^]*<span id="name">Wren_7<\/span>/);
    assert.ok(text.includes(`once you’ve drawn ${INVITE_PIXELS} pixels, you both get ${FRIEND_XP}&nbsp;XP`));
    assert.match(text, /<a class="get" href="https:\/\/apps\.apple\.com\/app\/paper-irl\/id6850892519">/);
    assert.ok(text.includes(qrSvg('https://paperirl.test/join/Wren_7')), 'a code for the same page, on a computer');
    assert.doesNotMatch(text, /holds 0|class="stats"|right now/, 'nothing to say about pixels yet');
  }
  // With something drawn, how they and their team are doing.
  app.store.paintCells([{ x: 5000, y: 5000 }], wren.team, wren.id);
  assert.match((await page('/join/Wren_7')).text, /Level 1 · holds 1 pixel<[^]*is in the lead right now/);
  assert.equal((await post('/api/register', { username: 'Rival', password: 'secret123' })).status, 200);
  const rival = app.store.playerByName('Rival')!;
  const other = TEAMS.find((t) => t !== wren.team)!;
  app.store.setTeam(rival.id, other);
  app.store.paintCells([{ x: 6000, y: 5000 }, { x: 6001, y: 5000 }], other, rival.id);
  assert.match((await page('/join/Wren_7')).text, new RegExp(`${team} is 2nd right now, and could use your help`));
});

test('an invitation from nobody says so, and still leads to the app', async () => {
  for (const path of ['/join/Nobody', '/join/%3Cscript%3Ealert(1)%3C%2Fscript%3E', '/join/%F0%9F%99%82', `/join/${'x'.repeat(500)}`]) {
    const { status, text } = await page(path);
    assert.equal(status, 404, path);
    assert.match(text, /This invitation doesn’t work any more[^]*Get it on the App Store/, path);
    assert.doesNotMatch(text, /alert\(1\)/, path);
    assert.equal(about(text).meta('robots'), 'noindex');
  }
  assert.ok((await page('/join/%E0%A4%A')).status < 500, 'a broken address is a bad request, not an error here');
});

test('links to share: the App Store everywhere, and names at the end of a link', () => {
  assert.equal(everyStore(STORE), 'https://apps.apple.com/app/paper-irl/id6850892519');
  assert.equal(everyStore('https://apps.apple.com/app/id1'), 'https://apps.apple.com/app/id1');
  const at = 'https://paperirl.test';
  assert.equal(joinLink(at, 'sam.park'), `${at}/join/sam.park`);
  // (Phones don't count a dot at the end as part of a link.)
  assert.equal(joinLink(at, 'sam.'), `${at}/join/sam%2E`);
  assert.equal(joinLink(at, 'a_b-_.'), `${at}/join/a_b%2D%5F%2E`);
  for (const name of ['sam.park', 'sam.', 'a_b-_.', '...', 'Wren_7']) {
    assert.equal(new URL(joinLink(at, name)).pathname.split('/').length, 3, name);
    // Pasted where the friend's name goes, it's the name.
    for (const text of [joinLink(at, name), `Join my team! ${joinLink(at, name)}`, `${joinLink(at, name)}?x=1`, `${joinLink(at, name)}\n`]) assert.equal(inviterIn(text), name, text);
    assert.equal(inviterIn(name), name);
  }
  assert.equal(inviterIn('Join my team on paper.irl, the game'), 'Join my team on paper.ir', 'cut where the field ends');
  assert.equal(inviterIn(`${at}/join/%E0%A4%A`), '%E0%A4%A');
  // What the app was opened with, or pasted: only an invitation counts.
  assert.equal(invitationIn(joinLink(at, 'sam.')), 'sam.');
  assert.equal(invitationIn(`Join my team!\n${at}/join/Wren_7?lang=es`), 'Wren_7');
  for (const text of ['', 'Wren_7', at, `${at}/support`, `${at}/join/`, 'https://example.com/?q=1']) assert.equal(invitationIn(text), null, text);
});

test('iPhones are told that invitations open the app, and nothing else does', async () => {
  const path = '/.well-known/apple-app-site-association';
  const { status, text, headers } = await page(path);
  assert.equal(status, 200);
  assert.match(headers.get('content-type')!, /^application\/json/);
  assert.deepEqual(JSON.parse(text), { applinks: { details: [{ appIDs: ['A1B2C3D4E5.io.github.flashdw.paperirl'], components: [{ '/': '/join/*' }] }] } });
  await elsewhere({ appleTeamId: undefined }, async (from) => assert.equal((await page(path, from)).status, 404));
});

test('the link of a name ending in a dot opens their page', async () => {
  assert.equal((await post('/api/register', { username: 'Sam.', password: 'secret123' })).status, 200);
  const { pathname } = new URL(joinLink('https://paperirl.test', 'Sam.'));
  assert.match((await page(pathname)).text, /<h1>Sam\. wants you on Team/);
});

test('a code to scan: a square with its three corners, and a white edge', () => {
  const svg = qrSvg('https://paperirl.test/join/Wren_7');
  const size = Number(svg.match(/viewBox="0 0 (\d+) \1"/)![1]);
  const dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  for (const [, x, y, w] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) for (let i = 0; i < Number(w); i++) dark[Number(y)][Number(x) + i] = true;
  const n = size - 8;
  assert.equal((n - 17) % 4, 0, 'a size codes come in');
  const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
  for (const [x0, y0] of [[4, 4], [4 + n - 7, 4], [4, 4 + n - 7]]) {
    finder.forEach((row, y) => assert.equal(dark[y0 + y].slice(x0, x0 + 7).map(Number).join(''), row));
  }
  for (let i = 0; i < size; i++) for (let e = 0; e < 4; e++) for (const cell of [dark[e][i], dark[size - 1 - e][i], dark[i][e], dark[i][size - 1 - e]]) assert.equal(cell, false);
});

test('the app is told where invitations lead, and gets a code for the App Store', async () => {
  assert.equal(((await (await fetch(`${url}/api/config`)).json()) as any).site, 'https://paperirl.test');
  const code = await page('/get-the-app.svg');
  assert.equal(code.status, 200);
  assert.match(code.headers.get('content-type')!, /^image\/svg\+xml/);
  assert.equal(code.text, qrSvg('https://apps.apple.com/app/paper-irl/id6850892519'));
  // Without a website address or the App Store page: no links in full, and nothing that needs them.
  await elsewhere({ publicUrl: undefined, appStoreUrl: undefined }, async (from) => {
    assert.equal(((await (await fetch(`${from}/api/config`)).json()) as any).site, null);
    const { meta, canonical, title } = about((await page('/', from)).text);
    assert.equal(title, 'paper.irl: color in the real world');
    assert.deepEqual([canonical, meta('og:url'), meta('og:image'), meta('apple-itunes-app')], [undefined, undefined, undefined, undefined]);
    assert.equal((await page('/get-the-app.svg', from)).status, 404);
    await fetch(`${from}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"username":"Solo","password":"secret123"}' });
    const invite = (await page('/join/solo', from)).text;
    assert.match(invite, /Solo wants you on Team[^]*coming to the App Store/);
    assert.doesNotMatch(invite, /class="code"|undefined|null/);
  });
});

test('the privacy policy, terms and help: with a way home, and how to get in touch', async () => {
  for (const path of ['/privacy', '/terms', '/support']) {
    const { status, text } = await page(path);
    assert.equal(status, 200, path);
    assert.match(text, /help@paperirl\.test/, path);
    assert.match(text, /<a class="brand" href="\/">/, path);
    assert.doesNotMatch(text, /undefined|\[object/, path);
  }
  const { text } = await page('/support');
  assert.match(text, /<strong>paperirl\.test\/join\/<\/strong> and your username/);
  assert.match(text, /get it on the App Store/);
  assert.match((await page('/privacy')).text, /<h2>The website<\/h2>/);
});

test('without the live map, the address says paper.irl is an iPhone app', async () => {
  await elsewhere({ staticDir: undefined }, async (from) => {
    const home = await page('/', from);
    assert.equal(home.status, 200);
    assert.match(home.text, /paper\.irl is an iPhone app/);
    assert.match(home.text, /href="https:\/\/apps\.apple\.com\/app\/paper-irl\/id6850892519">Get it on the App Store/);
    assert.doesNotMatch(home.text, /<script|id="root"/);
    assert.equal(about(home.text).meta('og:title'), 'paper.irl: color in the real world');
    for (const path of ['/index.html', '/assets/index-abc.js', '/play']) assert.equal((await page(path, from)).status, 404, path);
    assert.equal((await page('/api/config', from)).status, 200, 'the app plays on');
  });
  await elsewhere({ staticDir: undefined, appStoreUrl: 'https://apps.apple.com/app/id123?a=1&b="2' }, async (from) => {
    assert.match((await page('/', from)).text, /href="https:\/\/apps\.apple\.com\/app\/id123\?a=1&#38;b=&#34;2">Get it on the App Store/);
  });
  // The same while it isn't built.
  await elsewhere({ staticDir: join(dir, 'not-built') }, async (from) => assert.match((await page('/', from)).text, /paper\.irl is an iPhone app/));
});

test("the owner's password reset link opens a page that saves the new password, and logs in nobody there", async () => {
  const boss = (await post('/api/register', { username: 'Boss', password: 'secret123' })).body.token;
  const player = (await post('/api/register', { username: 'Forgetful', password: 'secret123' })).body;
  const link = (await post('/api/admin/reset-link', { username: 'Forgetful' }, boss)).body.url as string;
  assert.match(link, /^https:\/\/paperirl\.test\/\?reset=[\w-]{20,}$/);
  const { pathname, search, searchParams } = new URL(link);
  const { text } = await page(pathname + search);
  assert.match(text, /Set a new password/);
  assert.ok(!text.includes(searchParams.get('reset')!), 'the link is not repeated in the page');

  const token = searchParams.get('reset');
  assert.equal((await post('/api/password/reset', { token, password: 'abc', logIn: false })).status, 400);
  const done = await post('/api/password/reset', { token, password: 'brandnew9', logIn: false });
  assert.deepEqual(done, { status: 200, body: { ok: true, username: 'Forgetful' } });
  assert.equal((await fetch(`${url}/api/me`, { headers: { authorization: `Bearer ${player.token}` } })).status, 401, 'logged out everywhere');
  assert.equal((await post('/api/login', { username: 'Forgetful', password: 'brandnew9' })).status, 200);
  assert.match((await page('/?confirm=abc')).text, /Confirming your email/);
});

test("the owner's list of players has everyone, the newest first, with or without pixels", async () => {
  for (const username of ['Drew', 'NeverDrew']) assert.equal((await post('/api/register', { username, password: 'secret123' })).status, 200);
  const drew = app.store.playerByName('Drew')!;
  app.store.paintCells([{ x: 1000, y: 1000 }], drew.team, drew.id);
  const [first, second] = app.store.newestPlayers(2);
  assert.deepEqual([first.username, first.owned], ['NeverDrew', 0]);
  assert.deepEqual([second.username, second.owned, second.team], ['Drew', 1, drew.team]);
  assert.ok(Math.abs(Date.now() - first.joined) < 60_000);
  assert.equal(app.store.newestPlayers(200).length, (await (await fetch(`${url}/api/leaderboard?scope=world&period=all`)).json() as any).players);
});

test('with the browser version on (development), the address is the game to play', async () => {
  await elsewhere({ viewOnly: false }, async (from) => {
    for (const path of ['/', '/?reset=abc', '/anything']) {
      const { text } = await page(path, from);
      assert.match(text, /id="root"/, path);
      assert.doesNotMatch(text, /<meta name="paperirl-view-only"/, path);
    }
    assert.match((await page('/privacy', from)).text, /Privacy policy/);
    assert.equal((await page('/join/nobody', from)).status, 404);
  });
});

test('what browsers get: the live map on the live server, the game itself in development', () => {
  for (const setting of [undefined, '', 'nonsense']) {
    assert.equal(websiteFrom(setting, true), 'view');
    assert.equal(websiteFrom(setting, false), 'on');
  }
  for (const w of ['view', 'on', 'off'] as const) for (const live of [true, false]) assert.equal(websiteFrom(` ${w.toUpperCase()} `, live), w);
});

test('the built game is where the website changes it', () => {
  assert.match(INDEX, /<head>/);
  assert.match(INDEX, /<!--site-->[^]*<title>paper\.irl<\/title>[^]*<!--\/site-->/);
  assert.match(INDEX, /<noscript>[^]*<\/noscript>/);
  assert.ok(existsSync(new URL('../site/preview.jpg', import.meta.url)));
});
