/**
 * Writes the web page of an email with news (server/news.ts) as a made-up player would get it: the last
 * one, or the one with this name. To look at in a browser before it goes out:
 *   npx tsx scripts/news-preview.mts [name] > preview.html
 */
import { NEWS } from '../server/news.js';
import { newsMail } from '../server/newsMail.js';

const name = process.argv[2];
const news = name ? NEWS.find((n) => n.id === name) : NEWS.at(-1);
if (!news) {
  console.error(name ? `There is no news called ${name} in server/news.ts.` : 'There is no news in server/news.ts.');
  process.exit(1);
}
const mail = newsMail(news, { username: 'maple_fox', email: 'maple@example.com' }, 'https://example.com/stop-emails/x');
console.error(`To: ${news.to}, until ${news.until}\nSubject: ${mail.subject}\n\n${mail.text}`);
process.stdout.write(mail.html);
