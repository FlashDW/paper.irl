import { fileURLToPath } from 'node:url';
import { LANGS, LANGUAGES, type Lang } from '../shared/i18n.js';
import { everyStore } from '../shared/links.js';
import { esc } from './html.js';
import { inLang, type Words } from './lang.js';

/**
 * The game's website (paperirl.com): the live map to look at, and where to get the app to play. This is
 * what its pages say about themselves: in the browser's tab, in search results, and above all in the
 * card that comes up where a link to one is shared. The pages themselves are the built game (viewPage)
 * and those in pages.ts, invite.ts, support.ts, privacy.ts and terms.ts.
 */

/** Its icons, and the pictures links to it show (made by scripts/link-pictures.mjs), each at its own name: /favicon.ico. */
export const SITE_FILES = fileURLToPath(new URL('../site/', import.meta.url));
/** Goes up when the pictures change, so apps that show links don't go on using the old ones. */
export const PICTURES_VERSION = 2;

/** What every page is told. */
export interface Site {
  /** The website's address, for what has to be given in full (missing: not known). */
  site?: string | null;
  /** The app's App Store page. */
  appStoreUrl?: string;
  /** The page's language, … */
  t: Words;
  /** … and whether its address asks for it: the links to other pages do too then. */
  asked?: boolean;
}
export interface PageInfo extends Site {
  title: string;
  about: string;
  /** The page's own path on the website. */
  path?: string;
  /** Its picture (1200 × 630, one in each language), as a path without its ending, and what that shows. Not given: the website's own. */
  picture?: string;
  pictureAlt?: string;
  /** Not for search engines, such as an invitation. */
  unlisted?: boolean;
  /** What Safari's banner hands the app when it opens it: this page's address (an invitation). */
  forApp?: string;
  /** Safari on an iPhone offers the app at the top of the page, unless this is false. */
  banner?: boolean;
}

export const siteTitle = (t: Words) => t('Paper.irl: color in the real world');
const game = (t: Words) => t('Four teams are coloring in the real world. Walk, run, or ride to draw your color, and close a loop to fill it in.');
export const siteAbout = (t: Words) => `${game(t)} ${t('See the live map, and get the iPhone app to play.')}`;
/** The same, where there is no map to see. */
export const gameAbout = (t: Words) => `${game(t)} ${t('Get the iPhone app to play.')}`;

/** Another page of the website, as the links to it have it. */
export const pageAt = ({ t, asked }: Site, path: string) => (asked ? `${path}?lang=${t.lang}` : path);

/** At the bottom of every page: the others, and this one in the other language (`path`: where it is). */
export function pageLinks(site: Site, path?: string): string {
  const { t } = site;
  const other = LANGS.find((l) => l !== t.lang)!;
  return [
    `<a href="${pageAt(site, '/support')}">${t('Help')}</a>`,
    `<a href="${pageAt(site, '/privacy')}">${t('Privacy policy')}</a>`,
    `<a href="${pageAt(site, '/terms')}">${t('Terms of use')}</a>`,
    ...(path ? [`<a href="${esc(path)}?lang=${other}" hreflang="${other}" lang="${other}">${LANGUAGES[other]}</a>`] : []),
  ].join(' · ');
}

/** What goes into a page's <head> for all that. */
export function pageHead(p: PageInfo): string {
  const { t } = p;
  // (Without a language in its address, a page goes by the browser, and for a search engine it's in English.)
  const at = (lang: Lang) => esc(inLang(`${p.site}${p.path}`, lang));
  const url = p.site && p.path ? at(t.lang) : null;
  const picture = p.site ? `${p.site}${p.picture ?? '/preview'}${t.lang === 'en' ? '' : `-${t.lang}`}.jpg?v=${PICTURES_VERSION}` : null;
  const appId = p.appStoreUrl?.match(/\/id(\d+)/)?.[1];
  const meta = (kind: 'name' | 'property', name: string, content: string) => `<meta ${kind}="${name}" content="${esc(content)}">`;
  return [
    `<title>${esc(p.title)}</title>`,
    meta('name', 'description', p.about),
    p.unlisted ? meta('name', 'robots', 'noindex') : '',
    ...(url && !p.unlisted ? [`<link rel="canonical" href="${url}">`, ...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${at(l)}">`)] : []),
    meta('property', 'og:site_name', 'Paper.irl'),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', p.title),
    meta('property', 'og:description', p.about),
    url ? `<meta property="og:url" content="${url}">` : '',
    ...(picture
      ? [
          meta('property', 'og:image', picture),
          meta('property', 'og:image:type', 'image/jpeg'),
          meta('property', 'og:image:width', '1200'),
          meta('property', 'og:image:height', '630'),
          meta('property', 'og:image:alt', p.pictureAlt ?? t('Color in the real world: a map colored in by four teams, with a loop filling in with blue.')),
          meta('name', 'twitter:card', 'summary_large_image'),
        ]
      : []),
    appId && p.banner !== false ? meta('name', 'apple-itunes-app', `app-id=${appId}${p.forApp ? `, app-argument=${p.forApp}` : ''}`) : '',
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
export function viewPage(html: string, site: Site): string {
  const { t } = site;
  const about = siteAbout(t);
  const store = site.appStoreUrl ? `<p><a href="${esc(everyStore(site.appStoreUrl))}">${t('Get it on the App Store')}</a></p>` : '';
  const words = `<noscript><div style="max-width:28em;margin:12vh auto;padding:0 24px;line-height:1.5">
<h1>Paper.irl</h1>
<p>${about}</p>
${store}
<p>${t('The map needs JavaScript.')} ${pageLinks(site, '/')}</p>
</div></noscript>`;
  return html
    .replace(/<html lang="en">/, `<html lang="${t.lang}">`)
    .replace(/<head>/, (head) => `${head}\n${VIEW_ONLY}`)
    .replace(/<!--site-->[\s\S]*?<!--\/site-->/, () => pageHead({ ...site, title: siteTitle(t), about, path: '/', banner: false }))
    .replace(/<noscript>[\s\S]*?<\/noscript>/, () => words);
}
