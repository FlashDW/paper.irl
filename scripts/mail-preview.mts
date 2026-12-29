/**
 * Writes the web page of one of our emails as a made-up player would get it, to look at in a browser: the
 * news with this name (server/news.ts; without one, the last), or `confirm`, `taken` or `password`.
 * With `es` after the name: for a player whose app is in Spanish.
 *   npx tsx scripts/mail-preview.mts [name] [es] > preview.html
 */
import { readFileSync } from 'node:fs';
import { confirmMail, resetMail, takenMail, type Mail } from '../server/mail.js';
import { PICTURES } from '../server/mailLook.js';
import { NEWS } from '../server/news.js';
import { newsMail } from '../server/newsMail.js';
import { SITE_FILES } from '../server/site.js';

const site = 'https://example.com';
const asked = process.argv.slice(2);
const lang = asked.includes('es') ? 'es' : 'en';
const name = asked.find((a) => a !== 'es');
const maple = { username: 'maple_fox', team: 'green', email: 'maple@example.com', lang } as const;
const news = name ? NEWS.find((n) => n.id === name) : NEWS.at(-1);
const mail: Mail | undefined =
  name === 'confirm' ? confirmMail(maple, site, `${site}/?confirm=x`, true)
  : name === 'taken' ? takenMail(maple, site)
  : name === 'password' ? resetMail(maple, site, `${site}/?reset=x`)
  : news && newsMail(news, maple, site, `${site}/stop-emails/x`);
if (!mail) {
  console.error(name ? `There is no email called ${name}.` : 'There is no news in server/news.ts.');
  process.exit(1);
}
console.error(`${news ? `To: ${news.to}, until ${news.until}\n` : ''}Subject: ${mail.subject}\n\n${mail.text}`);
// (Its pictures go into the page, as they may not be on the website yet.)
process.stdout.write(
  mail.html.replace(/src="https:\/\/example\.com(\/[^"]+)"/g, (_, file: string) => {
    if (!file.startsWith(`${PICTURES}/`)) throw new Error(`${file} isn't one of the emails' pictures`);
    return `src="data:image/${file.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${readFileSync(`${SITE_FILES}${file}`).toString('base64')}"`;
  }),
);
