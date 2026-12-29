/**
 * The game's languages. It is written in English: every text stands in the code in English, and that
 * is also its key in the catalogs that have it in Spanish (shared/es.ts, client/src/es.ts and
 * server/es.ts). A text without a translation doesn't compile, and tests/languages.test.ts checks that
 * each translation fits its text.
 *
 * In a text, {name} is filled in (numbers are written the language's own way), and {n|pixel|pixels} is
 * the first word if n is 1, and otherwise the second (also where only the other language needs it:
 * "{k|took|took}"). What <b>tags</b> do is up to whoever shows the text (see `pieces`).
 */
export type Lang = 'en' | 'es';
export const LANGS: Lang[] = ['en', 'es'];
/** Each one's name in itself, for whoever is looking for it. */
export const LANGUAGES: Record<Lang, string> = { en: 'English', es: 'Español' };
export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);
export type Catalog = Readonly<Record<string, string>>;

/** The first of these languages ("es-MX", "fr"…) the game has. English, if it has none of them. */
export const pickLang = (wanted: readonly string[]): Lang => wanted.map((w) => w.toLowerCase().split('-')[0]).find(isLang) ?? 'en';

/** The names in a text: "n" and "who" in "{who} drew {n} {n|pixel|pixels}". */
type Names<S extends string> = S extends `${string}{${infer Slot}}${infer Rest}`
  ? (Slot extends `${infer Name}|${string}` ? Name : Slot) | Names<Rest>
  : never;
export type Vars<S extends string> = Record<Names<S>, string | number>;
/** What a text needs with it: nothing, if there is nothing to fill in. */
export type With<S extends string> = [Names<S>] extends [never] ? [] : [vars: Vars<S>];
/** The texts of a catalog that need nothing. */
export type Plain<K extends string> = K extends string ? ([Names<K>] extends [never] ? K : never) : never;
/** Gives a text in one language, filled in: `t('Level {n}', { n: 3 })`. */
export type Translate<K extends string> = <S extends K>(text: S, ...vars: With<S>) => string;

const SLOT = /\{(\w+)(?:\|([^|{}]*)\|([^|{}]*))?\}/g;
export function fill(text: string, vars: Readonly<Record<string, string | number>> = {}, locale?: string): string {
  return text.replace(SLOT, (_slot, name: string, one?: string, more?: string) => {
    const value = vars[name];
    if (one !== undefined) return value === 1 ? one : more!;
    return typeof value === 'number' ? value.toLocaleString(locale) : String(value ?? '');
  });
}

/** `t` for one language: `es` is its catalog, `locale` how it writes numbers. */
export const translator =
  <K extends string>(es: Readonly<Record<K, string>>, lang: Lang, locale: string): Translate<K> =>
  (text, ...[vars]) =>
    fill(lang === 'es' ? (es[text] ?? text) : text, vars, locale);

/** A text taken apart at its <tags>: words, and what is inside a tag (which may have tags in it too). */
export type Piece = string | { tag: string; inside: Piece[] };
export function pieces(text: string): Piece[] {
  const found: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(/<(\w+)>(.*?)<\/\1>/gs)) {
    if (m.index > at) found.push(text.slice(at, m.index));
    found.push({ tag: m[1], inside: pieces(m[2]) });
    at = m.index + m[0].length;
  }
  if (at < text.length) found.push(text.slice(at));
  return found;
}
