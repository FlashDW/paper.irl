import type { Request } from 'express';
import { isLang, pickLang, translator, type Lang, type Plain, type Translate } from '../shared/i18n.js';
import { SERVER_ES } from './es.js';

/**
 * The language the server answers in (how texts work: shared/i18n.ts). What it tells the app comes in
 * the one the app says (?lang=es with a request, `lang` when it connects), and in English if it says
 * none, as its versions before 1.4 do. Web pages go by their address too, and otherwise by the browser.
 * The log, and everything for whoever looks after the game, are in English.
 */
export type Key = keyof typeof SERVER_ES;
export type PlainKey = Plain<Key>;
/** Gives the server's texts in one language, `lang`. */
export type Words = Translate<Key> & { readonly lang: Lang };

const LOCALES: Record<Lang, string> = { en: 'en-US', es: 'es-419' };
const wordsIn = (lang: Lang): Words => Object.assign(translator(SERVER_ES, lang, LOCALES[lang]), { lang });
export const WORDS: Record<Lang, Words> = { en: wordsIn('en'), es: wordsIn('es') };

/** The texts in the language the app says (`lang`: whatever it sent). */
export const wordsFor = (lang: unknown): Words => WORDS[isLang(lang) ? lang : 'en'];
/** The texts for a web page, and whether its address asks for that language (or it's the browser's). */
export function pageWords(req: Request): { t: Words; asked: boolean } {
  const asked = isLang(req.query.lang);
  return { t: asked ? wordsFor(req.query.lang) : WORDS[pickLang(req.acceptsLanguages())], asked };
}

/** A link to the website, for someone who has the game in this language. (Without one, a page goes by their browser.) */
export const inLang = (url: string, lang: Lang = 'en') =>
  lang === 'en' ? url : `${url.replace(/^(https?:\/\/[^/]+)$/, '$1/')}${url.includes('?') ? '&' : '?'}lang=${lang}`;

/** A day such as '2026-12-29', written out. */
export const dayText = (day: string, t: Words) =>
  new Date(day).toLocaleDateString(LOCALES[t.lang], { dateStyle: 'long', timeZone: 'UTC' });
