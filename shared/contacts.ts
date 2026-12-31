import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * Finding friends among an iPhone's contacts (client/src/contacts.ts): the app doesn't send the contacts,
 * only a code made from each of their email addresses. The server makes the same codes from the addresses
 * of the players who want to be found, and says which are the same ("/api/friends/contacts").
 */

/** At most this many codes are looked up at once. */
export const MAX_CONTACTS = 5000;

const GMAIL = /@(gmail|googlemail)\.com$/;
/**
 * An address the way it is compared: contacts have it as someone once typed it. (To Gmail, dots and what
 * comes after a + make no difference.) Null: it isn't one.
 */
export function plainEmail(email: string): string | null {
  const e = email.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  if (!GMAIL.test(e)) return e;
  const name = e.replace(GMAIL, '').replace(/\+.*$/, '').replaceAll('.', '');
  return name ? `${name}@gmail.com` : null;
}

/** The code of an address, from which it can't be read back (null: that isn't an address). */
export function contactCode(email: string): string | null {
  const e = plainEmail(email);
  return e && bytesToHex(sha256(utf8ToBytes(`email:${e}`))).slice(0, 24);
}
export const isContactCode = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{24}$/.test(v);
