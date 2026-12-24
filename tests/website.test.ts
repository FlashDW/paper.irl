import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, type AppOptions } from '../server/app.js';

// The live server has no game to play at its address, only what the iPhone app and the App Store need.
const dir = mkdtempSync(join(tmpdir(), 'paperirl-website-'));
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
  admins: ['Boss'],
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
  return { status: r.status, text: await r.text() };
};
const post = async (path: string, body: object, token?: string) => {
  const r = await fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as any };
};

test('the address says paper.irl is an iPhone app, and has no game to play', async () => {
  const home = await page('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /paper\.irl is an iPhone app/);
  assert.match(home.text, /coming to the App Store/);
  assert.doesNotMatch(home.text, /<script|id="root"/);
  for (const path of ['/index.html', '/assets/index.js', '/play', '/src/main.tsx']) assert.equal((await page(path)).status, 404, path);
  assert.equal((await page('/api/config')).status, 200, 'the app plays on');

  const later = createApp({ ...opts, dbPath: join(dir, 'later.db'), appStoreUrl: 'https://apps.apple.com/app/id123?a=1&b="2' });
  const from = `http://localhost:${await later.listen()}`;
  try {
    assert.match((await page('/', from)).text, /href="https:\/\/apps\.apple\.com\/app\/id123\?a=1&#38;b=&#34;2">Get it on the App Store/);
  } finally {
    await later.close();
  }
});

test('the privacy policy, terms and help are still there, and send nobody to a website', async () => {
  for (const path of ['/privacy', '/terms', '/support']) {
    const { status, text } = await page(path);
    assert.equal(status, 200, path);
    assert.match(text, /help@paperirl\.test/, path);
    assert.doesNotMatch(text, /website|web browser|your browser|Safari|← Back|href="\/"/i, path);
  }
});

test("the owner's password reset link opens a page that saves the new password, and logs in nobody there", async () => {
  const boss = (await post('/api/register', { username: 'Boss', password: 'secret123' })).body.token;
  const player = (await post('/api/register', { username: 'Forgetful', password: 'secret123' })).body;
  const link = (await post('/api/admin/reset-link', { username: 'Forgetful' }, boss)).body.url as string;
  assert.match(link, /^https:\/\/paperirl\.test\/\?reset=\w+/);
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

test('with the browser version on (development), the address is the game', async () => {
  const built = join(dir, 'dist');
  mkdirSync(join(built, 'assets'), { recursive: true });
  writeFileSync(join(built, 'index.html'), '<div id="root"></div>');
  const dev = createApp({ ...opts, dbPath: join(dir, 'dev.db'), staticDir: built });
  const from = `http://localhost:${await dev.listen()}`;
  try {
    for (const path of ['/', '/?reset=abc', '/anything']) assert.match((await page(path, from)).text, /id="root"/, path);
    assert.match((await page('/privacy', from)).text, /Privacy policy/);
  } finally {
    await dev.close();
  }
});
