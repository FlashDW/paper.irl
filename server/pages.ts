/**
 * The website's small pages: behind the links in emails, to set a new password or confirm an address;
 * where there is nothing at an address; and, without the live map (WEBSITE=off, see config.ts), a home
 * page that says paper.irl is an iPhone app. Also what its longer ones look like (articlePage).
 */
import { everyStore } from '../shared/links.js';
import { esc } from './html.js';
import { GAME_ABOUT, pageHead, SITE_TITLE, type PageInfo } from './site.js';

/** What every page is told: the website's address, and the app's App Store page. */
export interface Site {
  site?: string | null;
  appStoreUrl?: string;
}

/** The logo and the game's name. */
export const BRAND = `<svg width="28" height="28" viewBox="0 0 3 3" shape-rendering="crispEdges" aria-hidden="true"><rect width="3" height="3" fill="#fff"/><rect width="1" height="1" fill="#e53935"/><rect x="1" y="1" width="1" height="1" fill="#141414"/><rect x="2" y="2" width="1" height="1" fill="#1e6fe5"/><rect x="2" width="1" height="1" fill="#f2c200"/><rect y="2" width="1" height="1" fill="#2e9d48"/></svg>paper.irl`;
/** At the bottom of every page. */
export const LINKS = '<a href="/support">Help</a> · <a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a>';

const STYLE = `
  :root { color-scheme: light; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #141414; }
  body { margin: 0; background: #f4f4f3; }
  .brand { display: flex; width: max-content; align-items: center; gap: 12px; font-size: 24px; font-weight: 700; letter-spacing: -0.01em; text-decoration: none; }`;

/** A longer page, to read: the privacy policy, the terms and the help. */
export const articlePage = (info: PageInfo, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${pageHead(info)}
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
  .links { margin-top: 40px; font-size: 14px; }
</style>
</head>
<body>
<main>
<a class="brand" href="/">${BRAND}</a>
${body}
<p class="links">${LINKS}</p>
</main>
</body>
</html>
`;

const page = (info: PageInfo, body: string) => `<!doctype html>
<html lang="en">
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
<a class="brand" href="/">${BRAND}</a>
${body}
<p class="links">${LINKS}</p>
</main>
</body>
</html>`;

const storeButton = ({ appStoreUrl }: Site) =>
  appStoreUrl ? `<a class="button" href="${esc(everyStore(appStoreUrl))}">Get it on the App Store</a>` : '<p>It’s coming to the App Store.</p>';

/** At the address itself, without the live map. */
export const homePage = (site: Site): string =>
  page(
    { ...site, title: SITE_TITLE, about: GAME_ABOUT, path: '/' },
    `<h1>paper.irl is an iPhone app</h1>
<p>The whole world is the map: move around to color it for your team, and close loops to fill them in.</p>
${storeButton(site)}
<p>Already have an account? Log in to the app with it: everything is still there.</p>`,
  );

/** Where there is nothing. */
export const nothingHerePage = (site: Site): string =>
  page(
    { ...site, title: 'Nothing here · paper.irl', about: GAME_ABOUT, unlisted: true },
    `<h1>There’s nothing at this address</h1>
<p>Check the link for a typing mistake.</p>
<a class="button" href="/">Go to paper.irl</a>`,
  );

/** An invitation (invite.ts) from someone who isn't there, or not by that name. */
export const noInvitePage = (site: Site): string =>
  page(
    { ...site, title: 'Play paper.irl', about: GAME_ABOUT, unlisted: true },
    `<h1>This invitation doesn’t work any more</h1>
<p>Whoever sent it may have a new username by now: ask them for a new link. You can also start playing, and join their team before you draw your first pixel.</p>
${storeButton(site)}`,
  );

/**
 * Sends the token in the address (`?reset=…` or `?confirm=…`) to the server, after taking it out of
 * the address so that a reload or a shared screenshot doesn't carry it.
 */
const script = (name: 'reset' | 'confirm', then: string) => `<script>
var token = new URLSearchParams(location.search).get('${name}');
history.replaceState(null, '', location.pathname);
var $ = function (id) { return document.getElementById(id); };
function send(path, body) {
  return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(
    function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
        return j;
      });
    },
    function () { throw new Error("Couldn't reach paper.irl. Check your connection and try again."); }
  );
}
function fail(e) { $('error').textContent = e.message; $('error').hidden = false; }
${then}
</script>`;

/** From a password reset link: sets the new password. The app is where the player then logs in. */
export const resetPage = (site: Site): string =>
  page(
    { ...site, title: 'Set a new password · paper.irl', about: 'Set a new password for your paper.irl account.', unlisted: true },
    `<form id="form">
<h1>Set a new password</h1>
<p>Then log in to the app with it. You'll be logged out on your devices until you do.</p>
<label for="password">New password</label>
<input id="password" type="password" minlength="6" required autocomplete="new-password" placeholder="At least 6 characters">
<p class="error" id="error" role="alert" hidden></p>
<button id="save">Save</button>
</form>
<div id="done" hidden>
<h1>Your new password is saved</h1>
<p>Open the paper.irl app and log in as <strong id="name"></strong>.</p>
</div>
<noscript><p>This page needs JavaScript to save your new password.</p></noscript>
${script(
  'reset',
  `$('form').addEventListener('submit', function (e) {
  e.preventDefault();
  $('save').disabled = true;
  $('error').hidden = true;
  send('/api/password/reset', { token: token, password: $('password').value, logIn: false }).then(function (r) {
    $('name').textContent = r.username;
    $('form').hidden = true;
    $('done').hidden = false;
  }).catch(fail).then(function () { $('save').disabled = false; });
});`,
)}`,
  );

/** From a confirmation email: confirms the address. */
export const confirmPage = (site: Site): string =>
  page(
    { ...site, title: 'Confirm your email · paper.irl', about: 'Confirm the email of your paper.irl account.', unlisted: true },
    `<h1 id="title">Confirming your email…</h1>
<p id="done" hidden>You can now log in to the paper.irl app with <strong id="email"></strong>, and use it to reset your password if you forget it.</p>
<p class="error" id="error" role="alert" hidden></p>
<noscript><p>This page needs JavaScript to confirm your email.</p></noscript>
${script(
  'confirm',
  `send('/api/email/confirm', { token: token }).then(function (r) {
  $('title').textContent = 'Your email is confirmed';
  $('email').textContent = r.email;
  $('done').hidden = false;
}).catch(function (e) { $('title').textContent = "Your email isn't confirmed"; fail(e); });`,
)}`,
  );

/**
 * From the link in an email with news (newsMail.ts): stops those, or lets them come again. `stopped`:
 * whether they are (null: nobody has this link). `again`: they have just been turned back on. (Only the
 * button does it, not opening the page: mail apps and virus scanners open links by themselves.)
 */
export const stopNewsPage = ({ contact, ...site }: Site & { contact?: string }, stopped: boolean | null, again = false): string => {
  const others = 'Emails you ask for, like a link to reset your password, still come.';
  return page(
    { ...site, title: 'News by email · paper.irl', about: 'Stop emails with news about paper.irl.', unlisted: true },
    stopped === null
      ? `<h1>This link doesn’t work</h1>
<p>Part of it may be missing, or the account it was for is gone. To stop emails with news about paper.irl, use the link in the newest one${
          contact ? `, or email <a href="mailto:${esc(contact)}">${esc(contact)}</a>` : ''
        }.</p>`
      : stopped
        ? `<h1>You won’t get news by email any more</h1>
<p>${others}</p>
<form method="post" action="?again"><button class="plain">Get news again</button></form>`
        : again
          ? `<h1>You’ll get news by email again</h1>
<p>Such as when there is a new version of paper.irl.</p>
<form method="post" action="?"><button class="plain">Stop these emails</button></form>`
          : `<h1>Stop news by email?</h1>
<p>You won’t hear about new versions of paper.irl and other news any more. ${others}</p>
<form method="post" action="?"><button>Stop these emails</button></form>`,
  );
};
