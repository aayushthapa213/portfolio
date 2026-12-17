/** What the ping's buttons and its scene both need to know. Per-frame values stay in the scene. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { ui } from '../runtime.ts';

export type RideView = 'seat' | 'behind';

interface PingState {
  /** The ping is loaded and the visitor is close enough to get on. */
  near: boolean;
  view: RideView;
  /** The pump key or button is down. */
  pump: boolean;
  /** Counts well-timed pushes, so the Pump button can flash. */
  pushes: number;
  /** How high the visitor's swing is going, in whole degrees. */
  height: number;
}

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const ping = createStore<PingState>(() => ({ near: false, view: 'seat', pump: false, pushes: 0, height: 0 }));
export const usePing = <T,>(sel: (s: PingState) => T): T => useStore(ping, sel);

export function getOn(): void {
  if (!ping.getState().near || ui.getState().riding) return;
  // A phone starts on the steadier view from behind; either can be chosen.
  ping.setState({ pump: false, height: 0, view: touch() ? 'behind' : 'seat' });
  ui.setState({ riding: true, map: false, card: null });
}

export function getOff(): void {
  if (!ui.getState().riding) return;
  ping.setState({ pump: false, height: 0 });
  ui.setState({ riding: false });
}
