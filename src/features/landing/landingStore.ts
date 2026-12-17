import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface LandingState {
  /** The live robot has drawn its first frame. */
  robotReady: boolean;
  /** The live robot failed or lost its context: the still takes over. */
  robotFailed: boolean;
  /** Which intro line is being spoken, or -1. */
  speaking: number;
  /** Explore was pressed: the robot flies through the village gate, then the world opens. */
  leaving: boolean;
}

export const landingStore = createStore<LandingState>(() => ({ robotReady: false, robotFailed: false, speaking: -1, leaving: false }));
export const useLanding = <T,>(sel: (s: LandingState) => T): T => useStore(landingStore, sel);

const KEY = 'fa:intro-skipped';

export function introSkipped(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function saveIntroSkipped(skipped: boolean): void {
  try {
    sessionStorage.setItem(KEY, skipped ? '1' : '0');
  } catch {
    /* the intro may show again on reload */
  }
}
