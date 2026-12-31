import { useSyncExternalStore } from 'react';
import { colorToHex } from '../../shared/grid';
import { CLEAR_COLORS, TEAM_COLORS, TEAMS, type Team } from '../../shared/protocol';
import { viewOnly } from './native';

/**
 * The teams' colors as this device shows them. Color-blind mode swaps them for shades that every kind
 * of color blindness can tell apart (CLEAR_COLORS), and gives each team a shape too: in the lists and
 * the drawing bar (.color-blind in styles.css) and inside the pixels on the map (teamMarks.ts).
 *
 * It's a switch in your settings, and it's on by itself if the iPhone is set to Differentiate Without
 * Color. The choice stays on this device: the server is never told (it is about you). On the website,
 * where nothing is saved, it lasts for the visit.
 */
const KEY = 'paperirl.colorblind';

/** What the switch was set to here (null: never touched). */
let chosen: boolean | null = null;
/** What the iPhone's own setting says. */
let phone = false;
const listeners = new Set<() => void>();

export const colorBlind = () => chosen ?? phone;

function show() {
  document.documentElement.classList.toggle('color-blind', colorBlind());
  for (const l of listeners) l();
}

/** Before the game is drawn: as it was left. */
export function startTeamColors() {
  const saved = viewOnly ? null : localStorage.getItem(KEY);
  chosen = saved === null ? null : saved === 'on';
  show();
}

export function setColorBlind(on: boolean) {
  chosen = on;
  if (!viewOnly) localStorage.setItem(KEY, on ? 'on' : 'off');
  show();
}

/** The iPhone's Differentiate Without Color is on or off (it goes by that until you use the switch). */
export function phoneSaysColorBlind(on: boolean) {
  if (phone === on) return;
  phone = on;
  show();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Whether color-blind mode is on; what uses it is drawn again when that changes. */
export const useColorBlind = () => useSyncExternalStore(subscribe, colorBlind);

/** A team's color, as shown on this device (0xRRGGBB, and as pages take it). */
export const teamColor = (team: Team) => (colorBlind() ? CLEAR_COLORS : TEAM_COLORS)[team];
export const teamHex = (team: Team) => colorToHex(teamColor(team));

const TEAM_OF_COLOR = new Map(TEAMS.map((t) => [TEAM_COLORS[t], t]));
/** The team a color from the server stands for (time-lapses come as colors, always the usual ones). */
export const teamOfColor = (color: number): Team | undefined => TEAM_OF_COLOR.get(color);
