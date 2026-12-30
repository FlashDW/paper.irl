/** Links to the game, as players share them. */

/** The app's App Store page without a country in it (/us/): it opens in everyone's own store. */
export const everyStore = (url: string) => url.replace(/^(https:\/\/apps\.apple\.com\/)[a-z]{2}\//, '$1');

/**
 * A player's own page on the game's website (`site`), to invite friends with: they join that player's
 * team. (Apps that show links leave out a dot or dash at the very end, so those are written as codes.)
 */
export const joinLink = (site: string, username: string) =>
  `${site}/join/${username.replace(/[._-]+$/, (end) => [...end].map((c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).join(''))}`;

/** The username in such a link (or a text with one), if there is one. */
export const invitationIn = (text: string): string | null => (/\/join\/[^\s/?#]/.test(text) ? inviterIn(text) : null);

/** Who invited you, as typed in: their username, or that link pasted. */
export function inviterIn(typed: string): string {
  const name = typed.match(/\/join\/([^\s/?#]+)/)?.[1];
  try {
    return (name ? decodeURIComponent(name) : typed).slice(0, 24);
  } catch {
    return name!.slice(0, 24);
  }
}
