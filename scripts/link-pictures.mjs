/**
 * Makes the pictures that links to the website show (site/preview.jpg, and site/invite-….jpg for each
 * team's invitations; the same with -es for the pages in Spanish) from the scene in link-pictures.html.
 * Only needed to change them. It uses three packages the game itself doesn't:
 *
 *   npm install --no-save three playwright @fontsource-variable/inter
 *   node scripts/link-pictures.mjs
 *
 * Then put PICTURES_VERSION in server/site.ts up by one, so apps that show links fetch the new ones.
 *
 * It makes those of our emails too (site/email/). For one about a new version (see server/news.ts), its
 * number drawn on the map; and what they all use: the logo, the squares on their cards, and the pictures
 * of those about an account.
 *
 *   node scripts/link-pictures.mjs 1.3
 *   node scripts/link-pictures.mjs emails
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const file = join(root, normalize(decodeURIComponent(req.url.split('?')[0])));
  if (!TYPES[extname(file)] || !existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] }).end(readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const at = `http://127.0.0.1:${server.address().port}`;
/** The scene, as a file in site/. */
async function picture(query, out, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error(e));
  await page.goto(`${at}/scripts/link-pictures.html${query}`);
  await page.waitForFunction(() => window.done, null, { timeout: 60_000 });
  await page.screenshot({ path: join(root, 'site', out), type: 'jpeg', quality: 90 });
  await page.close();
  console.log(`Made site/${out}`);
}

/** The logo, and the squares: the app's own icons (client/src/icons.tsx), its level and its switch, in the logo's colors. */
async function squares() {
  const icon = (paths) => `<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const SQUARES = {
    name: ['#e53935', icon('<path d="M4 20l1-4.2L16.3 4.5a2.26 2.26 0 0 1 3.2 3.2L8.2 19z"/><path d="M14 6.8l3.2 3.2"/>')],
    level: ['#ffb300', '<b>5</b>'],
    bell: ['#141414', icon('<path d="M6 16v-5.5a6 6 0 0 1 12 0V16l1.8 2.2H4.2z"/><path d="M10 21h4"/>')],
    switch: ['#2e9d48', '<svg width="30" height="18" viewBox="0 0 30 18"><rect width="30" height="18" rx="9" fill="#fff"/><circle cx="21" cy="9" r="6.6" fill="#2e9d48"/></svg>'],
    friends: ['#1e6fe5', icon('<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20v-1.5A3.5 3.5 0 0 1 6.5 15h6a3.5 3.5 0 0 1 3.5 3.5V20"/><path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6"/><path d="M21 20v-1.5a3.5 3.5 0 0 0-2.6-3.4"/>')],
    place: ['#ffb300', '<b>#1</b>'],
    play: ['#2e9d48', icon('<path d="M7 4.5v15l12-7.5z" fill="#fff"/>')],
    locate: ['#e53935', icon('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="#fff"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>')],
    online: ['#141414', icon('<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.8 12.7a9 9 0 0 1 12.4 0"/><path d="M9 16.3a4.3 4.3 0 0 1 6 0"/><circle cx="12" cy="19.6" r="0.8" fill="#fff"/>')],
    lock: ['#141414', icon('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2"/>')],
    loop: ['#e53935', icon('<path d="M5 8.5C5 5.5 7.5 4 10.5 4.2c2.2.1 3 1.3 5 1.5 2.6.2 4 1.9 4 4.3 0 2.2-1.3 3-1.5 5-.3 3-2.2 5-5.5 5C8.5 20 7 17.8 6.8 15 6.6 12.7 5 11.3 5 8.5z" fill="#fff" fill-opacity="0.35"/>')],
    soon: ['#141414', icon('<path d="M11 3.5l1.9 5.6 5.6 1.9-5.6 1.9L11 18.5l-1.9-5.6L3.5 11l5.6-1.9z" fill="#fff"/><path d="M19 16.5v4M17 18.5h4"/>')],
  };
  // (Three times the size they show at, for iPhones.)
  const page = await browser.newPage({ deviceScaleFactor: 3 });
  await page.goto(`${at}/scripts/link-pictures.html?nothing`, { waitUntil: 'commit' });
  await page.setContent(`<style>
    @font-face { font-family: Inter; src: url(${at}/node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2); font-weight: 100 900; }
    body { margin: 0; } div { width: 44px; height: 44px; display: grid; place-items: center; } b { font: 800 23px/1 Inter; color: #3a2600; } #logo, #logo svg { width: 42px; height: 42px; }
  </style><div id="logo">${readFileSync(join(root, 'site/icon.svg'), 'utf8')}</div>
  ${Object.entries(SQUARES).map(([name, [color, inside]]) => `<div id="${name}" style="background: ${color}">${inside}</div>`).join('')}`);
  await page.evaluate(() => document.fonts.load('800 23px Inter'));
  for (const name of ['logo', ...Object.keys(SQUARES)]) {
    await page.locator(`#${name}`).screenshot({ path: join(root, `site/email/${name}.png`) });
    console.log(`Made site/email/${name}.png`);
  }
}

const which = process.argv[2];
if (which === 'emails') {
  await picture('?draw=✓', 'email/confirm.jpg', 1200, 480);
  await picture('?draw=🔑', 'email/password.jpg', 1200, 480);
  await squares();
} else if (which) {
  await picture(`?draw=${which}`, `email/${which}.jpg`, 1200, 640);
} else {
  for (const [lang, end] of [['en', ''], ['es', '-es']]) {
    await picture(`?lang=${lang}`, `preview${end}.jpg`, 1200, 630);
    for (const team of ['red', 'blue', 'green', 'yellow']) await picture(`?team=${team}&lang=${lang}`, `invite-${team}${end}.jpg`, 1200, 630);
  }
}
await browser.close();
server.close();
