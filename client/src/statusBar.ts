import { useEffect, useState } from 'react';
import { isApp } from './native';

/**
 * The iPhone's status bar (clock, battery), which the game is drawn behind. Over the map it's dark, on
 * a light haze that keeps it readable (.native-app body::before in styles.css). Over the dark space
 * around the globe, or a team's color filling the screen, there is no haze, and it's light or dark.
 */
export type OnTop = 'map' | 'dark' | 'light';

/** What the parts of the game on screen ask for, in the order they came: the newest one has it. */
const asked = new Map<object, OnTop>();
let shown: OnTop | null = null;

function show() {
  const top = [...asked.values()].at(-1) ?? 'map';
  if (!isApp || top === shown) return;
  shown = top;
  const page = document.documentElement;
  if (top === 'map') page.removeAttribute('data-top');
  import('@capacitor/status-bar')
    .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: top === 'dark' ? Style.Dark : Style.Light }))
    .then(
      // (The haze only goes once the clock can be read without it.)
      () => top === shown && top !== 'map' && page.setAttribute('data-top', top),
      () => {},
    );
}

/** What is behind the status bar while this is on screen. */
export function useStatusBar(top: OnTop) {
  const [me] = useState(() => ({}));
  useEffect(() => {
    asked.set(me, top);
    show();
  }, [me, top]);
  useEffect(
    () => () => {
      asked.delete(me);
      show();
    },
    [me],
  );
}
