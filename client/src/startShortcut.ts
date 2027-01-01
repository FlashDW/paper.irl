import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isApp } from './native';
import { startupMark } from './startupLog';

/**
 * "Start drawing" from outside the app: the iPhone's Action button, Siri, or the Shortcuts app
 * (ios/App/App/StartDrawingPlugin.swift). iOS opens the app, and the page takes it from there.
 */
interface StartDrawingPlugin {
  /** Whether it was asked for since the last time. */
  take(): Promise<{ asked: boolean }>;
  addListener(event: 'asked', then: () => void): Promise<PluginListenerHandle>;
}
const plugin = isApp && Capacitor.isPluginAvailable('StartDrawing') ? registerPlugin<StartDrawingPlugin>('StartDrawing') : null;
export const hasStartShortcut = plugin !== null;

/** Calls `then` each time it is asked for (also if that is what opened the app). */
export function onStartAsked(then: () => void): () => void {
  if (!plugin) return () => {};
  const take = () =>
    void plugin.take().then(
      ({ asked }) => {
        if (!asked) return;
        startupMark('asked to start drawing');
        then();
      },
      () => {},
    );
  const listening = plugin.addListener('asked', take);
  take();
  return () => void listening.then((l) => l.remove(), () => {});
}
