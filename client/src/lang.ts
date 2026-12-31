import { useSyncExternalStore } from 'react';
import { fill, isLang, pickLang, type Lang, type Plain, type Translate } from '../../shared/i18n';
import { ES } from './es';
import { viewOnly } from './native';

/**
 * The language the game is shown in on this device: the phone's, unless another one was picked in the
 * profile (Display.tsx), which is kept here. On the website it's the browser's, unless the address asks
 * for one (?lang=es): nothing is saved there.
 *
 * `t` gives a text in it (how texts work: shared/i18n.ts), and `rich` (rich.tsx) one with <b>parts</b>
 * in it. Everything on screen is drawn again when it changes, as App uses `useLang`.
 */
export type Key = keyof typeof ES;
export type PlainKey = Plain<Key>;

const KEY = 'paperirl.language';
/** The one picked here (null: the phone's). */
let chosen: Lang | null = null;
let phone: Lang = 'en';
let now: { lang: Lang; locale: string } = { lang: 'en', locale: 'en-US' };
const listeners = new Set<() => void>();

export const lang = () => now.lang;
/** How numbers and dates are written: the way of the device's own country, where it goes by this language. */
export const locale = () => now.locale;
export const chosenLang = () => chosen;

const deviceLanguages = (): readonly string[] => (navigator.languages?.length ? navigator.languages : [navigator.language ?? 'en']);

function show() {
  const is = chosen ?? phone;
  const own = deviceLanguages().find((l) => l.toLowerCase().split('-')[0] === is);
  now = { lang: is, locale: own ?? (is === 'es' ? 'es-US' : 'en-US') };
  document.documentElement.lang = is;
  for (const l of listeners) l();
}

/** Before the game is drawn. */
export function startLang() {
  const saved = viewOnly ? new URLSearchParams(location.search).get('lang') : localStorage.getItem(KEY);
  chosen = isLang(saved) ? saved : null;
  phone = pickLang(deviceLanguages());
  show();
}

/** In the settings: picks a language (null: the phone's again). */
export function chooseLang(l: Lang | null) {
  chosen = l;
  if (l) localStorage.setItem(KEY, l);
  else localStorage.removeItem(KEY);
  show();
}

/** The language iOS shows the app in: the one of its own questions, and it can be set for this app alone. */
export function phoneSaysLang(l: string) {
  const is = pickLang([l]);
  if (phone === is) return;
  phone = is;
  show();
}

/** A page on this site (/support), in the language shown. (In English it's left to the browser, which goes by the phone too, unless English was picked here.) */
export const pageLink = (path: string) => (chosen || now.lang !== 'en' ? `${path}?lang=${now.lang}` : path);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The language; what uses it is drawn again when that changes. */
export const useLang = () => useSyncExternalStore(subscribe, lang);

/** A text in it, not filled in yet. */
export const words = (text: Key): string => (now.lang === 'es' ? ES[text] : text);
export const t: Translate<Key> = (text, ...[vars]) => fill(words(text), vars, now.locale);

/** A country's name in the language shown (`code`: "us"). The server and the borders have them in English. */
export function countryName(code: string, name: string): string {
  if (now.lang === 'en') return name;
  try {
    return new Intl.DisplayNames(now.locale, { type: 'region' }).of(code.toUpperCase()) ?? name;
  } catch {
    return name;
  }
}

/** What the iPhone calls things in its settings. (In Spain, Apple has other words than in the Americas.) */
export function settingsNames(): { settings: string; whileUsing: string; precise: string } {
  if (now.lang === 'en') return { settings: 'Settings', whileUsing: 'While Using the App', precise: 'Precise Location' };
  return now.locale === 'es-ES'
    ? { settings: 'Ajustes', whileUsing: 'Cuando se use la app', precise: 'Ubicación exacta' }
    : { settings: 'Configuración', whileUsing: 'Al usar la app', precise: 'Ubicación precisa' };
}
