import { fileURLToPath } from 'node:url';
import { everyStore } from '../shared/links.js';
import { esc } from './html.js';

/**
 * The game's website (paperirl.com): the live map to look at, and where to get the app to play. This is
 * what its pages say about themselves: in the browser's tab, in search results, and above all in the
 * card that comes up where a link to one is shared. The pages themselves are the built game (viewPage)
 * and those in pages.ts, invite.ts, support.ts, privacy.ts and terms.ts.
 */

/** Its icons, and the pictures links to it show (made by scripts/link-pictures.mjs), each at its own name: /favicon.ico. */
export const SITE_FILES = fileURLToPath(new URL('../site/', import.meta.url));
/** Goes up when the pictures change, so apps that show links don't go on using the old ones. */
export const PICTURES_VERSION = 1;

export const SITE_TITLE = 'paper.irl: color in the real world';
const GAME = 'Four teams are coloring in the real world. Walk, run, or ride to draw your color, and close a loop to fill it in.';
export const SITE_ABOUT = `${GAME} See the live map, and get the iPhone app to play.`;
/** The same, where there is no map to see. */
export const GAME_ABOUT = `${GAME} Get the iPhone app to play.`;

export interface PageInfo {
  title: string;
  about: string;
  /** The website's address, for what has to be given in full (missing: not known). */
  site?: string | null;
  /** The page's own path on it. */
  path?: string;
  /** Its picture (1200 × 630), as a path, and what that shows. Not given: the website's own. */
  picture?: string;
  pictureAlt?: string;
  /** Not for search engines, such as an invitation. */
  unlisted?: boolean;
  /** The app's App Store page: Safari on an iPhone offers the app at the top of the page… */
  appStoreUrl?: string;
  /** …unless this is false. */
  banner?: boolean;
}

/** What goes into a page's <head> for all that. */
export function pageHead(p: PageInfo): string {
  const url = p.site && p.path ? p.site + p.path : null;
  const picture = p.site ? `${p.site}${p.picture ?? '/preview.jpg'}?v=${PICTURES_VERSION}` : null;
  const appId = p.appStoreUrl?.match(/\/id(\d+)/)?.[1];
  const meta = (kind: 'name' | 'property', name: string, content: string) => `<meta ${kind}="${name}" content="${esc(content)}">`;
  return [
    `<title>${esc(p.title)}</title>`,
    meta('name', 'description', p.about),
    p.unlisted ? meta('name', 'robots', 'noindex') : '',
    url && !p.unlisted ? `<link rel="canonical" href="${esc(url)}">` : '',
    meta('property', 'og:site_name', 'paper.irl'),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', p.title),
    meta('property', 'og:description', p.about),
    url ? meta('property', 'og:url', url) : '',
    ...(picture
      ? [
          meta('property', 'og:image', picture),
          meta('property', 'og:image:type', 'image/jpeg'),
          meta('property', 'og:image:width', '1200'),
          meta('property', 'og:image:height', '630'),
          meta('property', 'og:image:alt', p.pictureAlt ?? 'Color in the real world: a map colored in by four teams, with a loop filling in with blue.'),
          meta('name', 'twitter:card', 'summary_large_image'),
        ]
      : []),
    appId && p.banner !== false ? meta('name', 'apple-itunes-app', `app-id=${appId}`) : '',
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    `<link rel="icon" href="/icon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Tells the built game that it is the website: the map to look at (viewOnly in client/src/native.ts). */
const VIEW_ONLY = '<meta name="paperirl-view-only" content="yes">';

/**
 * The website's own page: the built game's (`html`), which then only shows the live map. (Without
 * Safari's banner: this page doesn't scroll, so it would take that much of the map for good. It has a
 * button of its own.)
 */
export function viewPage(html: string, info: PageInfo): string {
  const store = info.appStoreUrl ? `<p><a href="${esc(everyStore(info.appStoreUrl))}">Get it on the App Store</a></p>` : '';
  const words = `<noscript><div style="max-width:28em;margin:12vh auto;padding:0 24px;line-height:1.5">
<h1>paper.irl</h1>
<p>${esc(info.about)}</p>
${store}
<p>The map needs JavaScript. <a href="/support">Help</a> · <a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a></p>
</div></noscript>`;
  return html
    .replace(/<head>/, (head) => `${head}\n${VIEW_ONLY}`)
    .replace(/<!--site-->[\s\S]*?<!--\/site-->/, () => pageHead({ banner: false, ...info }))
    .replace(/<noscript>[\s\S]*?<\/noscript>/, () => words);
}
