import { useCallback, useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { contactCode, MAX_CONTACTS } from '../../shared/contacts';
import type { FromContacts, LeaderboardEntry } from '../../shared/protocol';
import { api } from './api';
import { isApp } from './native';

/**
 * Friends from the iPhone's contacts (ios/App/App/ContactFriendsPlugin.swift), once a player has turned
 * that on. The contacts are read each time Friends is opened, so they are always the present ones. Their
 * names stay on the phone: the server only gets codes made from the email addresses (shared/contacts.ts),
 * keeps none of them, and answers which belong to players who have turned it on as well.
 */
/** What iOS lets the app see: all contacts, some the player picked, none, or it hasn't asked them yet. */
export type Access = 'all' | 'some' | 'no' | 'ask';
interface Person {
  name: string;
  emails: string[];
}
interface ContactFriendsPlugin {
  access(): Promise<{ access: Access }>;
  ask(): Promise<{ access: Access }>;
  read(): Promise<{ people: Person[] }>;
}
const plugin = isApp && Capacitor.isPluginAvailable('ContactFriends') ? registerPlugin<ContactFriendsPlugin>('ContactFriends') : null;
export const canReadContacts = plugin !== null;

/** A player in your contacts, and what they are called there ('' if nothing but an address is). */
export interface Suggested {
  name: string;
  player: LeaderboardEntry;
}

/** The codes of everyone's addresses, each with the name to show for it. */
export function codesOf(people: Person[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const { name, emails } of people) {
    for (const email of emails) {
      const code = contactCode(email);
      if (code && !names.get(code)) names.set(code, name.trim());
      if (names.size >= MAX_CONTACTS) return names;
    }
  }
  return names;
}
/** The players found, by the names they have in your contacts. */
export const suggestedFrom = (found: FromContacts['found'], names: Map<string, string>): Suggested[] =>
  found
    .map(({ code, player }) => ({ name: names.get(code) ?? '', player }))
    .sort((a, b) => (a.name || a.player.username).localeCompare(b.name || b.player.username));

/** The last answer, which will do for a while as long as the contacts are the same. */
const FRESH_MS = 10 * 60_000;
let last: { token: string; codes: string; at: number; found: Suggested[] } | null = null;

async function look(token: string): Promise<Suggested[]> {
  const names = codesOf((await plugin!.read()).people);
  const codes = [...names.keys()];
  const same = codes.join();
  if (last && last.token === token && last.codes === same && Date.now() - last.at < FRESH_MS) return last.found;
  const found = suggestedFrom((await api.friends.contacts(token, codes)).found, names);
  last = { token, codes: same, at: Date.now(), found };
  return found;
}

export interface FromMyContacts {
  /** Not known yet: null. */
  access: Access | null;
  /** Who was found (null: not looked yet). */
  found: Suggested[] | null;
  failed: boolean;
  /** Has iOS ask for the contacts, if it hasn't: what the player lets the app see. */
  ask: () => Promise<Access>;
}

/** Looks for friends in the contacts while `on`, as far as iOS lets it. */
export function useContacts(token: string, on: boolean): FromMyContacts {
  const [access, setAccess] = useState<Access | null>(null);
  const [found, setFound] = useState<Suggested[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Goes up when the app comes back: they may have changed what it sees, in the iPhone's settings. */
  const [back, setBack] = useState(0);
  useEffect(() => {
    if (!plugin) return;
    const see = () => {
      if (document.visibilityState !== 'visible') return;
      plugin.access().then((a) => (setAccess(a.access), setBack((n) => n + 1)), () => {});
    };
    see();
    document.addEventListener('visibilitychange', see);
    return () => document.removeEventListener('visibilitychange', see);
  }, []);
  const may = access === 'all' || access === 'some';
  useEffect(() => {
    if (!on) {
      last = null;
      setFound(null);
      setFailed(false);
    }
    if (!on || !may) return;
    let current = true;
    look(token).then(
      (f) => current && (setFound(f), setFailed(false)),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [token, on, may, back]);
  const ask = useCallback(async () => {
    const { access: now } = await plugin!.ask();
    setAccess(now);
    return now;
  }, []);
  return { access, found, failed, ask };
}
