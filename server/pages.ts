/**
 * The website's small pages: behind the links in emails, to set a new password or confirm an address;
 * where there is nothing at an address; and, without the live map (WEBSITE=off, see config.ts), a home
 * page that says paper.irl is an iPhone app. Also what its longer ones look like (articlePage).
 */
import { everyStore } from '../shared/links.js';
import { esc } from './html.js';
import { dayText, inLang, type Words } from './lang.js';
import { gameAbout, pageAt, pageHead, pageLinks, siteTitle, type PageInfo, type Site } from './site.js';

/** The logo and the game's name. */
export const BRAND = `<svg width="28" height="28" viewBox="0 0 3 3" shape-rendering="crispEdges" aria-hidden="true"><rect width="3" height="3" fill="#fff"/><rect width="1" height="1" fill="#e53935"/><rect x="1" y="1" width="1" height="1" fill="#141414"/><rect x="2" y="2" width="1" height="1" fill="#1e6fe5"/><rect x="2" width="1" height="1" fill="#f2c200"/><rect y="2" width="1" height="1" fill="#2e9d48"/></svg>paper.irl`;

const STYLE = `
  :root { color-scheme: light; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #141414; }
  body { margin: 0; background: #f4f4f3; }
  .brand { display: flex; width: max-content; align-items: center; gap: 12px; font-size: 24px; font-weight: 700; letter-spacing: -0.01em; text-decoration: none; }`;

/** What a longer page says, in one language. */
export interface Article {
  title: string;
  about: string;
  body: string;
}
/** A longer page, to read, at `path`: the privacy policy, the terms and the help. `updated`: since when it is as it is ('2026-12-29'). */
export const articlePage = (site: Site, path: string, { title, about, body }: Article, updated?: string) => `<!doctype html>
<html lang="${site.t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${pageHead({ ...site, title: `${title} · paper.irl`, about, path })}
<style>${STYLE}
  main { max-width: 680px; margin: 0 auto; padding: 28px 20px 64px; line-height: 1.6; font-size: 16px; }
  .brand { font-size: 18px; gap: 10px; }
  .brand svg { width: 22px; height: 22px; }
  h1 { font-size: 28px; letter-spacing: -0.01em; margin: 28px 0 4px; }
  h2 { font-size: 18px; margin: 32px 0 6px; }
  p, li { color: #333; }
  ul { padding-left: 20px; }
  li { margin: 6px 0; }
  a { color: #141414; text-underline-offset: 3px; }
  .updated { color: #777; margin: 0 0 24px; font-size: 14px; }
  .translated { font-size: 14px; }
  .links { margin-top: 40px; font-size: 14px; }
</style>
</head>
<body>
<main>
<a class="brand" href="${pageAt(site, '/')}">${BRAND}</a>
<h1>${title}</h1>
${updated ? `<p class="updated">${site.t('Last updated {day}', { day: dayText(updated, site.t) })}</p>\n` : ''}
${body.replace(/href="(\/[a-z]+)"/g, (_, other: string) => `href="${pageAt(site, other)}"`)}
<p class="links">${pageLinks(site, path)}</p>
</main>
</body>
</html>
`;

const page = (info: PageInfo, body: string) => `<!doctype html>
<html lang="${info.t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
${pageHead(info)}
<style>${STYLE}
  main { max-width: 420px; margin: 0 auto; padding: 14vh 24px 48px; line-height: 1.55; font-size: 16px; }
  h1 { font-size: 22px; line-height: 1.3; letter-spacing: -0.01em; margin: 24px 0 8px; text-wrap: balance; }
  p { color: #333; margin: 0 0 16px; }
  a { color: #141414; text-underline-offset: 3px; }
  label { display: block; font-weight: 600; font-size: 15px; margin: 20px 0 6px; }
  input { box-sizing: border-box; width: 100%; font: inherit; padding: 12px 14px; border: 1px solid #ccc; border-radius: 12px; background: #fff; }
  button, .button { display: block; box-sizing: border-box; width: 100%; font: inherit; font-weight: 600; text-align: center; text-decoration: none; color: #fff; background: #141414; border: 0; border-radius: 12px; padding: 13px 16px; margin: 16px 0; }
  button:disabled { opacity: .45; }
  button.plain { color: #141414; background: #fff; border: 1px solid #ccc; }
  .error { color: #c62828; }
  .links { font-size: 14px; margin-top: 32px; }
  [hidden] { display: none; }
</style>
</head>
<body>
<main>
<a class="brand" href="${pageAt(info, '/')}">${BRAND}</a>
${body}
<p class="links">${pageLinks(info, info.path)}</p>
</main>
</body>
</html>`;

const storeButton = ({ appStoreUrl, t }: Site) =>
  appStoreUrl ? `<a class="button" href="${esc(everyStore(appStoreUrl))}">${t('Get it on the App Store')}</a>` : `<p>${t('It’s coming to the App Store.')}</p>`;

/** At the address itself, without the live map. */
export const homePage = (site: Site): string => {
  const { t } = site;
  return page(
    { ...site, title: siteTitle(t), about: gameAbout(t), path: '/' },
    `<h1>${t('paper.irl is an iPhone app')}</h1>
<p>${t('The whole world is the map: move around to color it for your team, and close loops to fill them in.')}</p>
${storeButton(site)}
<p>${t('Already have an account? Log in to the app with it: everything is still there.')}</p>`,
  );
};

/** Where there is nothing. */
export const nothingHerePage = (site: Site): string => {
  const { t } = site;
  return page(
    { ...site, title: `${t('Nothing here')} · paper.irl`, about: gameAbout(t), unlisted: true },
    `<h1>${t('There’s nothing at this address')}</h1>
<p>${t('Check the link for a typing mistake.')}</p>
<a class="button" href="${pageAt(site, '/')}">${t('Go to paper.irl')}</a>`,
  );
};

/** An invitation (invite.ts) from someone who isn't there, or not by that name. */
export const noInvitePage = (site: Site): string => {
  const { t } = site;
  return page(
    { ...site, title: t('Play paper.irl'), about: gameAbout(t), unlisted: true },
    `<h1>${t('This invitation doesn’t work any more')}</h1>
<p>${t('Whoever sent it may have a new username by now: ask them for a new link. You can also start playing, and join their team before you draw your first pixel.')}</p>
${storeButton(site)}`,
  );
};

/** One of the page's texts, for its script. */
const quoted = (text: string) => JSON.stringify(text).replace(/</g, '\\u003c');

/**
 * Sends the token in the address (`?reset=…` or `?confirm=…`) to the server, after taking it out of
 * the address so that a reload or a shared screenshot doesn't carry it.
 */
const script = (name: 'reset' | 'confirm', t: Words, then: string) => `<script>
var token = new URLSearchParams(location.search).get('${name}');
history.replaceState(null, '', location.pathname);
var $ = function (id) { return document.getElementById(id); };
function send(path, body) {
  return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(
    function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ${quoted(t('Something went wrong. Try again.'))});
        return j;
      });
    },
    function () { throw new Error(${quoted(t("Couldn't reach paper.irl. Check your connection and try again."))}); }
  );
}
function fail(e) { $('error').textContent = e.message; $('error').hidden = false; }
${then}
</script>`;

/** From a password reset link: sets the new password. The app is where the player then logs in. */
export const resetPage = (site: Site): string => {
  const { t } = site;
  return page(
    { ...site, title: `${t('Set a new password')} · paper.irl`, about: t('Set a new password for your paper.irl account.'), unlisted: true },
    `<form id="form">
<h1>${t('Set a new password')}</h1>
<p>${t('Then log in to the app with it. You’ll be logged out on your devices until you do.')}</p>
<label for="password">${t('New password')}</label>
<input id="password" type="password" minlength="6" required autocomplete="new-password" placeholder="${t('At least 6 characters')}">
<p class="error" id="error" role="alert" hidden></p>
<button id="save">${t('Save')}</button>
</form>
<div id="done" hidden>
<h1>${t('Your new password is saved')}</h1>
<p>${t('Open the paper.irl app and log in as {name}.', { name: '<strong id="name"></strong>' })}</p>
</div>
<noscript><p>${t('This page needs JavaScript to save your new password.')}</p></noscript>
${script(
  'reset',
  t,
  `$('form').addEventListener('submit', function (e) {
  e.preventDefault();
  $('save').disabled = true;
  $('error').hidden = true;
  send('${inLang('/api/password/reset', t.lang)}', { token: token, password: $('password').value, logIn: false }).then(function (r) {
    $('name').textContent = r.username;
    $('form').hidden = true;
    $('done').hidden = false;
  }).catch(fail).then(function () { $('save').disabled = false; });
});`,
)}`,
  );
};

/** From a confirmation email: confirms the address. */
export const confirmPage = (site: Site): string => {
  const { t } = site;
  return page(
    { ...site, title: `${t('Confirm your email')} · paper.irl`, about: t('Confirm the email of your paper.irl account.'), unlisted: true },
    `<h1 id="title">${t('Confirming your email…')}</h1>
<p id="done" hidden>${t('You can now log in to the paper.irl app with {email}, and use it to reset your password if you forget it.', { email: '<strong id="email"></strong>' })}</p>
<p class="error" id="error" role="alert" hidden></p>
<noscript><p>${t('This page needs JavaScript to confirm your email.')}</p></noscript>
${script(
  'confirm',
  t,
  `send('${inLang('/api/email/confirm', t.lang)}', { token: token }).then(function (r) {
  $('title').textContent = ${quoted(t('Your email is confirmed'))};
  $('email').textContent = r.email;
  $('done').hidden = false;
}).catch(function (e) { $('title').textContent = ${quoted(t('Your email isn’t confirmed'))}; fail(e); });`,
)}`,
  );
};

/**
 * From the link in an email with news (newsMail.ts): stops those, or lets them come again. `stopped`:
 * whether they are (null: nobody has this link). `again`: they have just been turned back on. (Only the
 * button does it, not opening the page: mail apps and virus scanners open links by themselves.)
 */
export const stopNewsPage = ({ contact, ...site }: Site & { contact?: string }, stopped: boolean | null, again = false): string => {
  const { t } = site;
  const others = t('Emails you ask for, like a link to reset your password, still come.');
  const lang = site.asked ? `lang=${t.lang}` : '';
  const ask = (action: string, button: string) => `<form method="post" action="?${[action, lang].filter(Boolean).join('&amp;')}">${button}</form>`;
  const stop = t('Stop these emails');
  return page(
    { ...site, title: `${t('News by email')} · paper.irl`, about: t('Stop emails with news about paper.irl.'), unlisted: true },
    stopped === null
      ? `<h1>${t('This link doesn’t work')}</h1>
<p>${
          contact
            ? t('Part of it may be missing, or the account it was for is gone. To stop emails with news about paper.irl, use the link in the newest one, or email {contact}.', {
                contact: `<a href="mailto:${esc(contact)}">${esc(contact)}</a>`,
              })
            : t('Part of it may be missing, or the account it was for is gone. To stop emails with news about paper.irl, use the link in the newest one.')
        }</p>`
      : stopped
        ? `<h1>${t('You won’t get news by email any more')}</h1>
<p>${others}</p>
${ask('again', `<button class="plain">${t('Get news again')}</button>`)}`
        : again
          ? `<h1>${t('You’ll get news by email again')}</h1>
<p>${t('Such as when there is a new version of paper.irl.')}</p>
${ask('', `<button class="plain">${stop}</button>`)}`
          : `<h1>${t('Stop news by email?')}</h1>
<p>${t('You won’t hear about new versions of paper.irl and other news any more.')} ${others}</p>
${ask('', `<button>${stop}</button>`)}`,
  );
};
