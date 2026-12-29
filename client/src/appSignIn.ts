import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LoginProvider, ServerConfig } from '../../shared/protocol';
import type { SignInProof } from './api';
import { t } from './lang';
import { isApp } from './native';

/**
 * Signing in with Google or Apple in the iPhone app, which opens the iPhone's own sheets for them
 * (ios/App/App/SignInPlugin.swift): the buttons Google and Apple make for web pages don't work inside apps.
 */
interface SignInPlugin {
  google(o: { clientId: string }): Promise<{ token: string }>;
  apple(): Promise<{ token: string; code?: string; name?: string }>;
}
export const canSignInInApp = isApp && Capacitor.isPluginAvailable('SignIn');
const plugin = canSignInInApp ? registerPlugin<SignInPlugin>('SignIn') : null;

/** The server's settings as they are for this device: the app has its own client ids. */
export function forThisDevice(c: ServerConfig): ServerConfig {
  if (!isApp) return c;
  const { google = null, apple = null } = canSignInInApp ? c.app : {};
  return { ...c, signIn: { ...c.signIn, google, apple } };
}

/** Opens the sheet; null if the player closed it. */
export async function signInInApp(provider: LoginProvider, clientId: string): Promise<SignInProof | null> {
  const name = provider === 'google' ? 'Google' : 'Apple';
  try {
    if (!plugin) throw { code: 'FAILED' };
    return provider === 'google' ? await plugin.google({ clientId }) : await plugin.apple();
  } catch (e) {
    const code = (e as { code?: string } | null)?.code;
    if (code === 'CANCELLED' || code === 'BUSY') return null;
    throw new Error(
      code === 'OFFLINE'
        ? t('Couldn’t reach {name}. Check your connection and try again.', { name })
        : provider === 'apple'
          ? t('Couldn’t sign in with Apple. Check that you’re signed in to your Apple Account in the iPhone’s settings, then try again.')
          : t('Couldn’t sign in with {name}. Try again.', { name }),
    );
  }
}
