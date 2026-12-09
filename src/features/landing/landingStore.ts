import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface LandingState {
  /** The full-screen intro: not running, running, or over. */
  intro: 'off' | 'running' | 'done';
  /** The live Kiri has drawn its first frame. */
  kiriReady: boolean;
  /** The live Kiri failed or lost its context: the still takes over. */
  kiriFailed: boolean;
}

export const landingStore = createStore<LandingState>(() => ({ intro: 'off', kiriReady: false, kiriFailed: false }));
export const useLanding = <T,>(sel: (s: LandingState) => T): T => useStore(landingStore, sel);

const KEY = 'fa:intro';

function seen(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    /* the intro may play again on reload */
  }
}

/** Once per session, never for deep links or lite mode, never under reduced motion, only where a live Kiri will follow. */
export function wantsIntro(live: boolean): boolean {
  if (!live || seen()) return false;
  if (location.hash && location.hash !== '#') return false;
  return !new URLSearchParams(location.search).has('lite');
}
