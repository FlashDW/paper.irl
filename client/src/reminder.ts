import { Capacitor, registerPlugin } from '@capacitor/core';
import { t } from './lang';
import { isApp } from './native';

/**
 * A reminder to go out and draw, for someone new who opened the game at home: a notification the iPhone
 * itself sends at the time they picked (ios/App/App/ReminderPlugin.swift). The server knows nothing
 * about it. There is only ever one; it is called off once they have drawn.
 */
interface ReminderPlugin {
  /** `at`: when, in ms since 1970. */
  set(o: { at: number; title: string; body: string }): Promise<void>;
  cancel(): Promise<void>;
}
const plugin = isApp && Capacitor.isPluginAvailable('Reminder') ? registerPlugin<ReminderPlugin>('Reminder') : null;
export const canRemind = plugin !== null;

/** When it is due, kept to know whether there is one to call off. */
const KEY = 'paperirl.reminder';

export async function remind(at: Date): Promise<void> {
  await plugin?.set({
    at: at.getTime(),
    title: t('Time for your first loop'),
    body: t('Go around a block, and everything inside turns your team’s color.'),
  });
  localStorage.setItem(KEY, String(at.getTime()));
}

export function cancelReminder() {
  if (localStorage.getItem(KEY) === null) return;
  localStorage.removeItem(KEY);
  plugin?.cancel().catch(() => {});
}
