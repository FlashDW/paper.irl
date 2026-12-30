import { Capacitor, registerPlugin } from '@capacitor/core';
import { isApp } from './native';

/**
 * This device's login is kept where pages keep things. iOS may clear that when the phone runs out of
 * space, and it goes with the app when that is deleted. For someone playing without having signed in it
 * is the only way into their account, so in the app a copy goes into the iPhone's Keychain
 * (ios/App/App/KeptLoginPlugin.swift), from where it is put back. Logging out clears both.
 */
export const TOKEN_KEY = 'paperirl.token';

interface KeptLoginPlugin {
  read(): Promise<{ login?: string }>;
  keep(o: { login: string }): Promise<void>;
  forget(): Promise<void>;
}
const plugin = isApp && Capacitor.isPluginAvailable('KeptLogin') ? registerPlugin<KeptLoginPlugin>('KeptLogin') : null;

export const keepLogin = (login: string) => void plugin?.keep({ login }).catch(() => {});
export const forgetLogin = () => void plugin?.forget().catch(() => {});

/** The game waits this long for the Keychain. (Should it take longer, the game starts again with the login.) */
const PATIENCE_MS = 1500;

/** Before the game is drawn: puts the login back if the page has none any more. */
export async function restoreLogin(): Promise<void> {
  if (!plugin) return;
  const login = localStorage.getItem(TOKEN_KEY);
  if (login) return keepLogin(login); // (which it wasn't yet, for whoever logged in with an app from before)
  const restored = plugin.read().then(
    (kept) => {
      if (!kept?.login || localStorage.getItem(TOKEN_KEY)) return false;
      localStorage.setItem(TOKEN_KEY, kept.login);
      return true;
    },
    () => false,
  );
  const late = new Promise<'late'>((resolve) => setTimeout(resolve, PATIENCE_MS, 'late'));
  if ((await Promise.race([restored, late])) === 'late') void restored.then((there) => there && location.reload());
}

/** For the check on GitHub's Macs (startupLog.ts): whether the Keychain really keeps something, and forgets it. */
export async function tryKeychain(): Promise<string> {
  if (!plugin) return 'missing';
  try {
    const before = (await plugin.read())?.login;
    await plugin.keep({ login: 'a check' });
    await plugin.keep({ login: 'another check' });
    const kept = (await plugin.read())?.login;
    await plugin.forget();
    const after = (await plugin.read())?.login;
    if (before) await plugin.keep({ login: before });
    return kept === 'another check' && after === undefined ? 'works' : `gave "${kept}", then "${after}"`;
  } catch (e) {
    return (e as Error).message;
  }
}
