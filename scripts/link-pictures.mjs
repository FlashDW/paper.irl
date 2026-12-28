/**
 * Makes the pictures that links to the website show (site/preview.jpg, and site/invite-….jpg for each
 * team's invitations) from the scene in link-pictures.html. Only needed to change them. It uses three
 * packages the game itself doesn't:
 *
 *   npm install --no-save three playwright @fontsource-variable/inter
 *   node scripts/link-pictures.mjs
 *
 * Then put PICTURES_VERSION in server/site.ts up by one, so apps that show links fetch the new ones.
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
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
page.on('pageerror', (e) => console.error(e));
for (const team of [null, 'red', 'blue', 'green', 'yellow']) {
  const out = `site/${team ? `invite-${team}` : 'preview'}.jpg`;
  await page.goto(`http://127.0.0.1:${server.address().port}/scripts/link-pictures.html${team ? `?team=${team}` : ''}`);
  await page.waitForFunction(() => window.done, null, { timeout: 60_000 });
  await page.screenshot({ path: join(root, out), type: 'jpeg', quality: 90 });
  console.log(`Made ${out}`);
}
await browser.close();
server.close();
