import { Capacitor, registerPlugin } from '@capacitor/core';
import { isApp } from './native';

/**
 * The player's own words for Siri to start drawing, without the game's name in them
 * (ios/App/App/SiriPhrasePlugin.swift). iOS keeps them, and Apple's own screen adds and changes them.
 */
interface SiriPhrasePlugin {
  read(): Promise<{ phrase?: string }>;
  set(): Promise<{ phrase?: string }>;
}
const plugin = isApp && Capacitor.isPluginAvailable('SiriPhrase') ? registerPlugin<SiriPhrasePlugin>('SiriPhrase') : null;
export const canSetSiriPhrase = plugin !== null;

/** What they say, null if they haven't added anything. */
export const readSiriPhrase = async (): Promise<string | null> => (await plugin?.read())?.phrase || null;
/** Opens Apple's screen for it, and answers the same once they are done there. Fails if Apple's screen does. */
export const setSiriPhrase = async (): Promise<string | null> => (await plugin?.set())?.phrase || null;
