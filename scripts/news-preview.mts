/**
 * Writes the web page of an email with news (server/news.ts) as a made-up player would get it: the last
 * one, or the one with this name. To look at in a browser before it goes out:
 *   npx tsx scripts/news-preview.mts [name] > preview.html
 */
import { readFileSync } from 'node:fs';
import { NEWS } from '../server/news.js';
import { newsMail, PICTURES } from '../server/newsMail.js';
import { SITE_FILES } from '../server/site.js';

const name = process.argv[2];
const news = name ? NEWS.find((n) => n.id === name) : NEWS.at(-1);
if (!news) {
  console.error(name ? `There is no news called ${name} in server/news.ts.` : 'There is no news in server/news.ts.');
  process.exit(1);
}
const site = 'https://example.com';
const mail = newsMail(news, { username: 'maple_fox', team: 'green', email: 'maple@example.com' }, site, `${site}/stop-emails/x`);
console.error(`To: ${news.to}, until ${news.until}\nSubject: ${mail.subject}\n\n${mail.text}`);
// (Its pictures go into the page, as they aren't on the website yet.)
process.stdout.write(
  mail.html.replace(/src="https:\/\/example\.com(\/[^"]+)"/g, (_, file: string) => {
    if (!file.startsWith(`${PICTURES}/`)) throw new Error(`${file} isn't one of the emails' pictures`);
    return `src="data:image/${file.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${readFileSync(`${SITE_FILES}${file}`).toString('base64')}"`;
  }),
);
