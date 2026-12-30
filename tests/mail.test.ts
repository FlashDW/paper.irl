import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { confirmMail, resetMail, takenMail, type Mail } from '../server/mail.js';
import { PICTURES, SQUARES, type Square } from '../server/mailLook.js';
import { newsMail } from '../server/newsMail.js';
import { reportsMail, weekMail } from '../server/ownerMail.js';
import { SITE_FILES } from '../server/site.js';

// How our emails look: like the app, and readable without their pictures.
const SITE = 'https://example.com';
const sam = { username: 'sam.park', team: 'yellow', email: 'sam@example.com' } as const;
const AT = Date.UTC(2027, 0, 4, 14);
const report = { id: 1, player: 'B4d.name', team: 'red', reporter: 'sam.park', reason: 'name', note: 'See <b>evil.example/x</b>', at: AT } as const;
const week = (site?: string) =>
  weekMail({ from: AT - 7 * 86_400_000, to: AT, site, joined: [sam], steps: { opened: 3, joined: 1, drew: 1, looped: 0, saved: 1, back: 0 }, stepsBefore: null, players: 9, drew: [{ ...sam, n: 12 }], drawn: 12, before: null, teams: { red: 1, blue: 0, green: 0, yellow: 12 }, reported: 0 });

const mails: Record<string, Omit<Mail, 'to'>> = {
  confirm: confirmMail(sam, SITE, `${SITE}/?confirm=x`, true),
  taken: takenMail(sam, SITE),
  password: resetMail(sam, SITE, `${SITE}/?reset=x`),
  news: newsMail(
    { id: 'x', to: 'everyone', until: '2027-01-10', subject: 'News', preview: 'New.', title: 'What’s new', intro: 'hello.', body: [[{ square: 'level', title: 'Levels', text: 'Everyone’s.' }]] },
    sam,
    SITE,
    `${SITE}/stop-emails/x`,
  ),
  reports: reportsMail([report], undefined, SITE),
  week: week(SITE),
};
const pictures = (html: string) => [...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1].replace(`${SITE}${PICTURES}/`, ''));
/** What is left of an email without its tags, pictures and styles. */
const words = (html: string) =>
  html
    .replace(/^[^]*<body[^>]*>/, '')
    .replace(/<!--[^]*?-->|(?:&#847;&zwnj;&nbsp;)+|\u200b/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

for (const [name, { html, text }] of Object.entries(mails)) {
  test(`the look of our emails: ${name}`, () => {
    assert.equal(pictures(html)[0], 'logo.png');
    for (const file of pictures(html)) assert.ok(statSync(`${SITE_FILES}${PICTURES}/${file}`).size < 200_000, file);
    assert.equal(html.match(/<img /g)!.length, html.match(/<img [^>]* alt="/g)!.length, 'what a picture shows is said too');
    assert.ok(html.includes(`<a href="${SITE}"`), 'the logo opens the website');
    assert.doesNotMatch(html + text, /undefined|null|\[object|NaN/);
    // (Mail apps would make links of names with a dot in them, and of what players write.)
    const body = html.slice(html.indexOf('<body'));
    assert.doesNotMatch(body + text, /sam\.park|B4d\.name|evil\.example/);
    assert.doesNotMatch(body, /<b>evil/);
    assert.ok(html.length < 60_000, 'Gmail cuts off emails of more than about 100 KB');
    for (const tag of ['table', 'tr', 'td', 'div', 'p', 'a']) {
      const count = (what: string) => html.match(new RegExp(what, 'g'))?.length;
      assert.equal(count(`<${tag}[ >]`), count(`</${tag}>`), `every <${tag}> is closed`);
    }
  });
}

test('the emails about an account say it all without their pictures', () => {
  assert.equal(
    words(mails.confirm.html),
    'Then you can log in with it, and reset your password if you forget it. Paper.irl S Confirm your email ' +
      'Hi sam.park, confirm this address to log in with it and to reset your password if you forget it. Confirm my email The link works for a day. ' +
      'News about the game Now and then we also email you what’s new. Each of those emails has a link to stop them. If you didn’t ask for this, ignore this email.',
  );
  assert.equal(
    mails.password.text.replace(/\u200b/g, ''),
    `Hi sam.park, someone (hopefully you) asked to reset the password of your Paper.irl account.

Choose a new password: ${SITE}/?reset=x

The link works for an hour.

If you didn’t ask for this, ignore this email: your password stays as it is.

— Paper.irl`,
  );
  assert.equal(
    words(mails.password.html),
    'Choose a new one. The link works for an hour. Paper.irl S Reset your password Hi sam.park, someone (hopefully you) asked to reset the password of your Paper.irl account. ' +
      'Choose a new password The link works for an hour. If you didn’t ask for this, ignore this email: your password stays as it is.',
  );
  assert.match(words(mails.taken.html), /You already have an account Someone asked to use this email address/);
  // The picture and the button do the same.
  assert.deepEqual([pictures(mails.confirm.html), pictures(mails.password.html), pictures(mails.taken.html)], [['logo.png', 'confirm.jpg', 'bell.png'], ['logo.png', 'password.jpg'], ['logo.png']]);
  assert.equal(mails.confirm.html.split(`href="${SITE}/?confirm=x"`).length - 1, 2);
  assert.equal(mails.password.html.split(`href="${SITE}/?reset=x"`).length - 1, 2);
  // Their own square, as in the app: the letter on yellow is dark.
  for (const m of [mails.confirm, mails.password, mails.taken, mails.news]) assert.match(m.html, /background:#f2c200;[^"]*color:#3a2e00">S</);
  // Without news there's no word of it.
  assert.doesNotMatch(confirmMail(sam, SITE, `${SITE}/?confirm=x`).html, /News|bell\.png/);
});

test('without the website’s address the emails about the game have no pictures', () => {
  for (const { html } of [reportsMail([report]), week()]) {
    assert.deepEqual(pictures(html), []);
    assert.doesNotMatch(html, /<a |undefined/);
    assert.match(words(html), /^Paper\.irl /);
  }
  assert.match(words(mails.reports.html), /^Paper\.irl A player was reported B4d\.name \(Team Red\) was reported for an offensive username\. “See <b>evil\.example\/x<\/b>”/);
  assert.match(words(mails.week.html), /^Paper\.irl Dec 28 to Jan 4 Joined 1 9 in all Drew 1 of 9 players Pixels drawn 12 /);
});

test('each square has its picture', () => {
  for (const square of Object.keys(SQUARES) as Square[]) assert.ok(statSync(`${SITE_FILES}${PICTURES}/${square}.png`).size > 0);
});
