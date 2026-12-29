import { Fragment, type ReactNode } from 'react';
import { fill, pieces, type Piece, type Vars } from '../../shared/i18n';
import { locale, words, type Key } from './lang';

type Show = (inside: ReactNode) => ReactNode;
type Tags<S extends string> = S extends `${string}</${infer Tag}>${infer Rest}` ? Tag | Tags<Rest> : never;
type Parts<S extends string> = Vars<S> & Record<Exclude<Tags<S>, 'b'>, Show> & { b?: Show };

const strong: Show = (inside) => <b>{inside}</b>;

/**
 * A text of the game with something in the middle of it, such as a link: what goes for each <tag> in
 * the text is given by its name (<b> is bold unless told otherwise).
 *
 *   rich('Just looking? <look>Look around</look> first.', { look: (words) => <button …>{words}</button> })
 */
export function rich<S extends Key>(text: S, ...[parts]: object extends Parts<S> ? [parts?: Parts<S>] : [parts: Parts<S>]): ReactNode {
  const by = (parts ?? {}) as Record<string, Show | string | number>;
  const show = (p: Piece, i: number): ReactNode => (
    <Fragment key={i}>
      {typeof p === 'string'
        ? fill(p, by as Record<string, string | number>, locale())
        : ((by[p.tag] as Show | undefined) ?? strong)(p.inside.map(show))}
    </Fragment>
  );
  return pieces(words(text)).map(show);
}
