import { useSyncExternalStore } from 'react';

/**
 * Players you've blocked: their names are hidden from you (on leaderboards and their profile, as
 * "Blocked player"), also once they change them. Kept on this device only; nobody is told. (The server
 * hears of it to keep their friend requests away, whatever phone you're on: see MyFriends.block.)
 */
const KEY = 'paperirl.blocked';

/** Someone who can be blocked: `key` stays the same whatever they call themselves (see PlayerStats). */
export interface Blockable {
  username: string;
  key?: string;
}

/**
 * How they are kept: "name#key", with the name in lower case; only "name" if there was no key to go
 * by (blocked in the app's version 1.2 or before). No username has a "#" in it.
 */
const entryFor = ({ username, key }: Blockable) => username.toLowerCase() + (key ? `#${key}` : '');
/** Whether an entry is for this player: by the key where both have one, or else by the name. */
const isFor = (entry: string, { username, key }: Blockable) => {
  const [name, known] = entry.split('#');
  return known && key ? known === key : name === username.toLowerCase();
};

/** The list with a player on it, or not on it (on it once, by their present name; the newest 500). */
export const withBlocked = (list: string[], player: Blockable, on: boolean): string[] => {
  const rest = list.filter((e) => !isFor(e, player));
  return on ? [...rest, entryFor(player)].slice(-500) : rest;
};

export const isBlocked = (list: string[], player: Blockable) => list.some((e) => isFor(e, player));

const read = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return [];
  }
};

// The list as last read (the same array until it changes, as useSyncExternalStore needs).
let list: string[] | null = null;
const listeners = new Set<() => void>();
const current = () => (list ??= read());

const save = (next: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // (Storage full or off: blocked until this page is closed.)
  }
  list = next;
  for (const l of listeners) l();
};

/** Whether you've blocked them, as it is now. */
export const isHidden = (player: Blockable) => isBlocked(current(), player);
export const setBlocked = (player: Blockable, on: boolean) => save(withBlocked(current(), player, on));

/** Players seen just now: the ones blocked by their name alone are known by their key from now on. */
export function keepBlocked(seen: Blockable[]) {
  const byName = new Set(current().filter((e) => !e.includes('#')));
  const known = byName.size ? seen.filter((p) => p.key && byName.has(p.username.toLowerCase())) : [];
  if (known.length) save(known.reduce((l, p) => withBlocked(l, p, true), current()));
}

/** Who you've blocked, kept up to date (for isBlocked). */
export const useBlocked = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    current,
  );
