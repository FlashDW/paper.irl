import { colorToHex } from '../shared/grid.js';
import { TEAM_COLORS, type Team } from '../shared/protocol.js';
import type { Lang } from '../shared/i18n.js';
import { esc } from './html.js';
import { inLang } from './lang.js';

/**
 * How our emails look: like the app. Its top bar (the logo, and the reader's own square), a white card
 * with a picture of the map, cards with a square each, and the black button. Mail apps know less than
 * browsers: hence the tables, and the styles on everything. Nothing that matters is in a picture alone,
 * as some don't show those.
 */
export interface MailPage {
  /** The website's address: the pictures are there, and the logo opens it. (Without one there's no logo.) */
  site?: string;
  subject: string;
  /** What mail apps show after the subject, in their list of emails. */
  preview?: string;
  /** Who it's for: their own square is at the top, as in the app. (`lang`: the language it's in, if that isn't English.) */
  reader?: { username: string; team: Team; lang?: Lang };
  /** Across the top of the card: a file in site/email/, and what it shows. */
  picture?: { file: string; shows: string };
  title: string;
  /** What it says (HTML: see paragraph and card). */
  body: string;
  button?: { text: string; url: string };
  /** A line under the button, … */
  after?: string;
  /** … and more after that (HTML). */
  more?: string;
  /** Under the card, in small print, and a link there. */
  small?: string;
  link?: { text: string; url: string };
}

/** The squares on cards (site/email/, by scripts/link-pictures.mjs): their color, and the tint of the card around them. */
export const SQUARES = {
  name: ['#e53935', '#fdecec'],
  level: ['#ffb300', '#fff8e1'],
  bell: ['#141414', '#f4f4f3'],
  switch: ['#2e9d48', '#e6f4ea'],
  friends: ['#1e6fe5', '#eaf2fd'],
  place: ['#ffb300', '#fff8e1'],
  play: ['#2e9d48', '#e6f4ea'],
  locate: ['#e53935', '#fdecec'],
  online: ['#141414', '#f4f4f3'],
  lock: ['#141414', '#f4f4f3'],
  loop: ['#e53935', '#fdecec'],
  soon: ['#141414', '#f4f4f3'],
} as const;
export type Square = keyof typeof SQUARES;
/** Something new, or good to know, with its square. */
export interface Card {
  square: Square;
  title: string;
  text: string;
}
/** Where the pictures are on the website. */
export const PICTURES = '/email';

export const INK = '#141414';
export const INK_2 = '#5c5c5c';
const FONT = "font-family:Inter,-apple-system,system-ui,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
// (Long names break where they have to.)
const BREAK = 'word-break:break-word;overflow-wrap:anywhere';
export const SMALL = `font-size:13px;line-height:1.5;color:${INK_2};${BREAK}`;
export const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const image = (site: string, file: string, more: string) => `<img src="${esc(`${site}${PICTURES}/${file}`)}" ${more}>`;

export const paragraph = (text: string) => `<p style="margin:6px 4px 14px;font-size:16px;line-height:1.5;color:${INK_2};${BREAK}">${esc(text)}</p>`;

export function card(site: string, c: Card): string {
  const [color, tint] = SQUARES[c.square];
  return `<table ${TABLE} width="100%" style="margin:0 0 8px;background:${tint};border-radius:14px"><tr>
<td width="44" valign="top" style="padding:12px 0 12px 12px">${image(site, `${c.square}.png`, `width="44" height="44" alt="" style="display:block;border-radius:12px;background:${color}"`)}</td>
<td style="padding:11px 14px 12px 13px"><p style="margin:0;font-size:16px;line-height:1.35;font-weight:600;color:${INK}">${esc(c.title)}</p>
<p style="margin:2px 0 0;font-size:14px;line-height:1.45;color:${INK_2}">${esc(c.text)}</p></td>
</tr></table>`;
}

export function mailPage(m: MailPage): string {
  const { site, reader, button } = m;
  const name = `<span style="${site ? 'padding-left:11px;' : ''}font-size:22px;font-weight:700;letter-spacing:-.02em;vertical-align:middle">Paper.irl</span>`;
  const top = site
    ? `<a href="${esc(inLang(site, reader?.lang))}" style="color:${INK};text-decoration:none">${image(site, 'logo.png', 'width="42" height="42" alt="" style="vertical-align:middle;border-radius:10px;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.18)"')}${name}</a>`
    : name;
  const square =
    reader &&
    `<td width="36"><table ${TABLE} width="36"><tr><td width="36" height="36" align="center" aria-hidden="true" style="background:${colorToHex(TEAM_COLORS[reader.team])};border-radius:10px;font-size:17px;line-height:36px;font-weight:700;color:${reader.team === 'yellow' ? '#3a2e00' : '#fff'}">${esc(reader.username[0].toUpperCase())}</td></tr></table></td>`;
  const picture =
    site && m.picture
      ? image(site, m.picture.file, `width="520" alt="${esc(m.picture.shows)}" style="display:block;width:100%;height:auto;border-radius:22px 22px 0 0;font-size:14px;line-height:1.5;color:${INK_2}"`)
      : '';
  const lines = [
    // (Without the filler, mail apps show the beginning of the email after a short preview.)
    m.preview && `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.preview)}${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>`,
    `<table ${TABLE} width="100%" style="background:#eceae6"><tr><td align="center" style="padding:20px 12px 32px;${FONT}">`,
    `<!--[if mso]><table ${TABLE} width="520"><tr><td><![endif]-->`,
    `<table ${TABLE} width="100%" style="max-width:520px;text-align:left">`,
    `<tr><td style="padding:0 4px 14px"><table ${TABLE} width="100%"><tr><td height="42">${top}</td>${square ?? ''}</tr></table></td></tr>`,
    '<tr><td style="background:#fff;border-radius:22px">',
    picture && button ? `<a href="${esc(button.url)}" style="color:${INK_2};text-decoration:none">${picture}</a>` : picture,
    `<table ${TABLE} width="100%"><tr><td style="padding:24px 18px 22px">`,
    `<h1 style="margin:0 4px;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-.02em;color:${INK}">${esc(m.title)}</h1>`,
    m.body,
    button &&
      `<table ${TABLE} width="100%" style="margin:16px 0 0"><tr><td align="center" style="background:${INK};border-radius:14px;mso-padding-alt:15px 18px"><a href="${esc(button.url)}" style="display:block;padding:15px 18px;font-size:17px;line-height:1.2;font-weight:600;color:#fff;text-decoration:none">${esc(button.text)}</a></td></tr></table>`,
    m.after && `<p style="margin:12px 4px 0;text-align:center;${SMALL}">${esc(m.after)}</p>`,
    m.more && `<div style="margin:20px 0 0">${m.more}</div>`,
    '</td></tr></table>',
    '</td></tr>',
    (m.small || m.link) &&
      `<tr><td style="padding:18px 14px 0"><p style="margin:0;${SMALL}">${[
        m.small && esc(m.small),
        m.link && `<a href="${esc(m.link.url)}" style="color:${INK_2};font-weight:600">${esc(m.link.text)}</a>`,
      ]
        .filter(Boolean)
        .join('<br>')}</p></td></tr>`,
    '</table>',
    '<!--[if mso]></td></tr></table><![endif]-->',
    '</td></tr></table>',
  ];
  return `<!doctype html>
<html lang="${reader?.lang ?? 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(m.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#eceae6;${FONT};color:${INK};-webkit-text-size-adjust:100%">
${lines.filter(Boolean).join('\n')}
</body>
</html>`;
}
