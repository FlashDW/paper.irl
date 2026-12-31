import { colorToHex } from '../shared/grid.js';
import { FRIEND_XP, INVITE_PIXELS } from '../shared/levels.js';
import { everyStore, joinLink } from '../shared/links.js';
import { TEAMS, TEAM_COLORS, TEAM_NAMES, type PlayerStats, type Team } from '../shared/protocol.js';
import { esc } from './html.js';
import { inLang } from './lang.js';
import { BRAND } from './pages.js';
import { qrSvg } from './qr.js';
import { pageAt, pageHead, pageLinks, type Site } from './site.js';

/**
 * A player's own page to invite friends with, at /join/ and their username: who wants you on which
 * team, where to get the app, and how to say who invited you in it (which then asks: that team, or a
 * different one, from version 1.6). On a computer it shows a code that opens
 * the same page on a phone. On an iPhone with the app (from the version that has InvitationPlugin.swift),
 * the link opens the app instead. Without it, the button to the App Store copies the link, as nothing
 * else gets through there, and the app can paste it. Older versions take it pasted or typed.
 */

/** What is written on each team's color, and its own darker shade for writing on white. */
const INK: Record<Team, string> = { red: '#fff', blue: '#fff', green: '#fff', yellow: '#3a2e00' };
const ON_WHITE: Record<Team, string> = { red: '#e53935', blue: '#1e6fe5', green: '#2e9d48', yellow: '#8a6d00' };

/** The squares behind it, as on the app's welcome screen: always the same ones. */
const MOSAIC = (() => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: 34 }, () => {
    const [x, y, size, alpha, delay] = [rand() * 100, rand() * 100, 10 + rand() ** 2 * 54, 0.1 + rand() * 0.24, rand() * 4];
    return `<i style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${size.toFixed()}px;height:${size.toFixed()}px;opacity:${alpha.toFixed(2)};animation-delay:-${delay.toFixed(1)}s"></i>`;
  }).join('');
})();

/** How their team is doing (by how many are ahead of it), to get someone going. */
const STANDING = [
  'Team {team} is in the lead right now. Help keep it that way.',
  'Team {team} is 2nd right now, and could use your help.',
  'Team {team} is 3rd right now, and could use your help.',
  'Team {team} is last right now, and could use your help.',
] as const;

export function invitePage({ from, teams, ...site }: Site & { from: PlayerStats; teams: Record<Team, number> }): string {
  const { t } = site;
  const name = esc(from.username);
  const team = t(TEAM_NAMES[from.team]);
  const store = site.appStoreUrl && esc(everyStore(site.appStoreUrl));
  const path = joinLink('', from.username);
  const link = site.site ? inLang(site.site + path, t.lang) : null;
  /** The invitation itself, for the app. */
  const invitation = site.site ? site.site + path : null;
  const ahead = TEAMS.filter((other) => teams[other] > teams[from.team]).length;
  // (Nothing before anyone has drawn.)
  const standing = TEAMS.some((other) => teams[other]) ? t(STANDING[ahead], { team }) : '';
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${colorToHex(TEAM_COLORS[from.team])}">
${pageHead({
  ...site,
  title: t('{name} wants you on Team {team}', { name: from.username, team }),
  about: t('Join {name} on Paper.irl, the game where you color in the real world by moving around it. You both get {xp} XP.', { name: from.username, xp: FRIEND_XP }),
  path,
  picture: `/invite-${from.team}`,
  pictureAlt: t('Join me on Team {team}: a map with a loop filling in with its color.', { team }),
  unlisted: true,
  forApp: invitation ?? undefined,
})}
<style>
  :root { --team: ${colorToHex(TEAM_COLORS[from.team])}; --ink: ${INK[from.team]}; --on-white: ${ON_WHITE[from.team]}; color-scheme: light; font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #141414; -webkit-text-size-adjust: 100%; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f4f3; font-size: 16px; line-height: 1.5; }
  a { color: inherit; text-underline-offset: 3px; }
  .hero { position: relative; overflow: hidden; color: var(--ink); background: radial-gradient(120% 85% at 50% 28%, rgba(255,255,255,.28) 0%, rgba(255,255,255,0) 55%, rgba(0,0,0,.24) 100%) var(--team); padding: calc(18px + env(safe-area-inset-top)) 24px 56px; text-align: center; }
  .hero > :not(.mosaic) { position: relative; }
  /* (Fainter behind the words.) */
  .mosaic { position: absolute; inset: 0; -webkit-mask-image: radial-gradient(ellipse 190px 42% at 50% 56%, rgba(0,0,0,.28) 45%, #000); mask-image: radial-gradient(ellipse 190px 42% at 50% 56%, rgba(0,0,0,.28) 45%, #000); }
  .mosaic i { position: absolute; background: #fff; border-radius: 22%; translate: -50% -50%; }
  .brand { display: inline-flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 700; letter-spacing: -.01em; text-decoration: none; }
  .brand svg { border-radius: 5px; }
  .badge { width: 72px; height: 72px; margin: 26px auto 18px; border-radius: 20px; background: #fff; color: var(--on-white); display: grid; place-items: center; font-size: 36px; font-weight: 750; line-height: 1; box-shadow: 0 12px 40px rgba(0,0,0,.22); }
  h1 { margin: 0 auto; max-width: 14em; font-size: clamp(30px, 9vw, 36px); line-height: 1.12; font-weight: 750; letter-spacing: -.025em; text-wrap: balance; overflow-wrap: anywhere; }
  .about { margin: 14px auto 0; max-width: 27em; font-size: 17px; text-wrap: balance; }
  .stats { display: inline-block; margin: 16px 0 0; padding: 5px 13px; border-radius: 99px; background: rgba(255,255,255,.2); font-size: 14px; font-weight: 600; }
  .get { display: inline-block; margin: 24px 0 0; min-width: 260px; padding: 16px 28px; border-radius: 16px; background: #fff; color: var(--on-white); font-size: 17px; font-weight: 700; text-decoration: none; box-shadow: 0 10px 30px rgba(0,0,0,.2); }
  .get:active { transform: scale(.98); }
  .fine { margin: 12px 0 0; font-size: 13.5px; opacity: .85; }
  .code { display: none; }
  .how { max-width: 520px; margin: -28px auto 0; position: relative; padding: 0 16px 48px; }
  .card { background: #fff; border-radius: 22px; padding: 26px 24px 28px; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 8px 30px rgba(0,0,0,.08); }
  h2 { margin: 0 0 18px; font-size: 20px; letter-spacing: -.015em; overflow-wrap: anywhere; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 18px; }
  li { position: relative; padding-left: 44px; color: #333; }
  li b { color: #141414; }
  li::before { content: attr(data-n); position: absolute; left: 0; top: -2px; width: 30px; height: 30px; border-radius: 9px; background: var(--team); color: var(--ink); display: grid; place-items: center; font-size: 15px; font-weight: 700; }
  .name { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 6px 6px 6px 14px; border-radius: 12px; background: #f4f4f3; }
  .name span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 700; color: #141414; -webkit-user-select: all; user-select: all; }
  .name button { font: inherit; font-size: 14px; font-weight: 600; border: 0; border-radius: 9px; padding: 8px 14px; background: #141414; color: #fff; cursor: pointer; }
  .map { display: block; margin-top: 14px; padding: 15px; border-radius: 16px; background: #fff; text-align: center; font-weight: 600; text-decoration: none; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 4px 16px rgba(0,0,0,.06); }
  .links { margin: 26px 0 0; text-align: center; font-size: 14px; color: #5c5c5c; }
  .links a { color: #141414; }
  @media (min-width: 721px) {
    h1 { font-size: 46px; }
    .badge { width: 88px; height: 88px; margin: 44px auto 22px; border-radius: 24px; font-size: 44px; }
    .hero { padding-bottom: 76px; }
    .mosaic { -webkit-mask-image: radial-gradient(ellipse 420px 42% at 50% 45%, rgba(0,0,0,.28) 45%, #000); mask-image: radial-gradient(ellipse 420px 42% at 50% 45%, rgba(0,0,0,.28) 45%, #000); }
    .how { margin-top: -44px; }
  }
  /* On a computer: a code for the phone, instead of a button to the App Store. */
  @media (min-width: 721px) and (hover: hover) and (pointer: fine) {
    .code { display: inline-flex; align-items: center; gap: 20px; margin: 28px 0 0; padding: 14px 26px 14px 14px; border-radius: 22px; background: #fff; color: #333; text-align: left; box-shadow: 0 10px 30px rgba(0,0,0,.2); }
    .code svg { width: 132px; height: 132px; }
    .code b { display: block; color: #141414; font-size: 18px; }
    .code a { color: var(--on-white); }
    .code + .phone { display: none; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .mosaic i { animation: float 5.5s ease-in-out infinite alternate; }
    @keyframes float { to { translate: -50% calc(-50% - 16px); } }
  }
</style>
</head>
<body>
<header class="hero">
<div class="mosaic" aria-hidden="true">${MOSAIC}</div>
<a class="brand" href="${pageAt(site, '/')}">${BRAND}</a>
<div class="badge" aria-hidden="true">${esc(from.username[0].toUpperCase())}</div>
<h1>${t('{name} wants you on Team {team}', { name, team })}</h1>
${from.owned ? `<p class="stats">${t('Level {level} · holds {n} {n|pixel|pixels}', { level: from.level, n: from.owned })}</p>` : ''}
<p class="about">${t('Color in the real world: walk, run, or ride to draw, and close a loop to fill it in.')} ${standing}</p>
${
  store && link
    ? `<div class="code">${qrSvg(link)}<span><b>${t('Open this on your iPhone')}</b>${t('Point its camera at the code.')}<br><a href="${store}">${t('See it on the App Store')}</a></span></div>
`
    : ''
}<div class="phone">
${store ? `<a class="get" href="${store}">${t('Get it on the App Store')}</a>\n<p class="fine">${t('Free, for iPhone')}</p>` : `<p class="about"><b>${t('It’s coming to the App Store.')}</b></p>`}
</div>
</header>
<main class="how">
<div class="card">
<h2>${t('How to join {name}', { name })}</h2>
<ol>
<li data-n="1">${invitation && store ? t('<b>Get the app</b> with the button on this page, and open it. The button also copies your invitation.') : t('<b>Get the app</b> and open it.')}</li>
<li data-n="2">${invitation && store ? t('Right at the start, tap <b>Invited by a friend?</b> If your iPhone asks whether the app may paste, allow it. If the name isn’t filled in by itself, enter it:') : t('Right at the start, tap <b>Invited by a friend?</b> and enter this username:')}
<div class="name"><span id="name">${name}</span><button id="copy" type="button" hidden>${t('Copy')}</button></div></li>
<li data-n="3">${t('<b>Start drawing.</b> Once you’ve drawn {n} pixels, you both get {xp} XP.', { n: INVITE_PIXELS, xp: FRIEND_XP }).replace(' XP', '&nbsp;XP')}</li>
</ol>
</div>
<a class="map" href="${pageAt(site, '/')}">${t('See the live map')}</a>
<p class="links">${pageLinks(site, path)}</p>
</main>
<script>
${invitation ? `// The way to the App Store takes the invitation along: copied, right as the button is tapped.
var get = document.querySelector('.get');
if (get) get.addEventListener('click', function () {
  var link = ${JSON.stringify(invitation).replace(/</g, '\\u003c')}, copied = false;
  var put = function (e) { e.preventDefault(); e.clipboardData.setData('text/plain', link); copied = true; };
  document.addEventListener('copy', put);
  try { document.execCommand('copy'); } catch (e) {}
  document.removeEventListener('copy', put);
  if (!copied && navigator.clipboard) navigator.clipboard.writeText(link).catch(function () {});
});
` : ''}var copy = document.getElementById('copy');
if (navigator.clipboard) {
  copy.hidden = false;
  copy.addEventListener('click', function () {
    navigator.clipboard.writeText(document.getElementById('name').textContent).then(function () {
      copy.textContent = '${t('Copied')}';
      setTimeout(function () { copy.textContent = '${t('Copy')}'; }, 2000);
    }, function () {});
  });
}
</script>
</body>
</html>`;
}
