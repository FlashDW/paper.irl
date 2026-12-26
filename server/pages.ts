/**
 * What the server shows at its own address now that paper.irl is an iPhone app: a page saying so, and
 * the pages behind the links to set a new password or confirm an email. (The game itself is only
 * served in development: see `website` in config.ts.)
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<style>
  :root { color-scheme: light; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #141414; }
  body { margin: 0; background: #f4f4f3; }
  main { max-width: 420px; margin: 0 auto; padding: 14vh 24px 48px; line-height: 1.55; font-size: 16px; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 24px; font-weight: 700; letter-spacing: -0.01em; }
  h1 { font-size: 22px; letter-spacing: -0.01em; margin: 24px 0 8px; }
  p { color: #333; margin: 0 0 16px; }
  a { color: #141414; text-underline-offset: 3px; }
  label { display: block; font-weight: 600; font-size: 15px; margin: 20px 0 6px; }
  input { box-sizing: border-box; width: 100%; font: inherit; padding: 12px 14px; border: 1px solid #ccc; border-radius: 12px; background: #fff; }
  button, .button { display: block; box-sizing: border-box; width: 100%; font: inherit; font-weight: 600; text-align: center; text-decoration: none; color: #fff; background: #141414; border: 0; border-radius: 12px; padding: 13px 16px; margin: 16px 0; }
  button:disabled { opacity: .45; }
  .error { color: #c62828; }
  .links { font-size: 14px; margin-top: 32px; }
  [hidden] { display: none; }
</style>
</head>
<body>
<main>
<div class="brand"><svg width="28" height="28" viewBox="0 0 3 3" shape-rendering="crispEdges" aria-hidden="true"><rect width="3" height="3" fill="#fff"/><rect width="1" height="1" fill="#e53935"/><rect x="1" y="1" width="1" height="1" fill="#141414"/><rect x="2" y="2" width="1" height="1" fill="#1e6fe5"/><rect x="2" width="1" height="1" fill="#f2c200"/><rect y="2" width="1" height="1" fill="#2e9d48"/></svg>paper.irl</div>
${body}
<p class="links"><a href="/support">Help</a> · <a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a></p>
</main>
</body>
</html>`;

/** At the address itself. */
export const homePage = ({ appStoreUrl }: { appStoreUrl?: string }): string =>
  page(
    'paper.irl',
    `<h1>paper.irl is an iPhone app</h1>
<p>The whole world is the map: move around to color it for your team, and close loops to fill them in.</p>
${appStoreUrl ? `<a class="button" href="${esc(appStoreUrl)}">Get it on the App Store</a>` : '<p>It’s coming to the App Store.</p>'}
<p>Already have an account? Log in to the app with it: everything is still there.</p>`,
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
export const resetPage = (): string =>
  page(
    'Set a new password · paper.irl',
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
export const confirmPage = (): string =>
  page(
    'Confirm your email · paper.irl',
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
