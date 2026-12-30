import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { invitationIn } from '../../shared/links';
import { isApp } from './native';

/**
 * A friend's invitation, without typing their username (ios/App/App/InvitationPlugin.swift). With the
 * app installed, their link opens it. Without it, the link opens their page (server/invite.ts), which
 * copies the link on the way to the App Store; here, "Invited by a friend?" then pastes it.
 */
interface InvitationPlugin {
  linkCopied(): Promise<{ link: boolean }>;
  paste(): Promise<{ text: string }>;
  addListener(event: 'opened', then: (e: { url: string }) => void): Promise<PluginListenerHandle>;
}
const plugin = isApp && Capacitor.isPluginAvailable('Invitation') ? registerPlugin<InvitationPlugin>('Invitation') : null;
export const canTakeInvitations = plugin !== null;

/** Who invited them, from a link that opened the app, until they have an account. */
const KEY = 'paperirl.invitedBy';
export const keptInvitation = {
  get: () => localStorage.getItem(KEY),
  keep: (friend: string) => localStorage.setItem(KEY, friend),
  forget: () => localStorage.removeItem(KEY),
};

/** Calls `then` with the friend's username when their link opens the app (also if it started it). */
export function onInvitation(then: (friend: string) => void): () => void {
  if (!plugin) return () => {};
  const listening = plugin.addListener('opened', ({ url }) => {
    const friend = invitationIn(url);
    if (friend) then(friend);
  });
  return () => void listening.then((l) => l.remove(), () => {});
}

/** Whether they have copied a link, which may be an invitation: looked up now, and when the app comes back. */
export function useLinkCopied(): boolean {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!plugin) return;
    let current = true;
    const look = () => {
      if (document.visibilityState === 'visible') plugin.linkCopied().then(({ link }) => current && setCopied(link), () => {});
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return copied;
}

/** The friend whose invitation they have copied ('' if none, or they don't let the app paste). iOS asks them first. */
export async function pasteInvitation(): Promise<string> {
  if (!plugin) return '';
  try {
    if (!(await plugin.linkCopied()).link) return '';
    return invitationIn((await plugin.paste()).text) ?? '';
  } catch {
    return '';
  }
}
