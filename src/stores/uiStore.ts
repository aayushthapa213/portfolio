/** Interface state that is not in the URL. The open case study is part of the route (see utils/nav.ts). */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface UiState {
  menuOpen: boolean;
  setMenuOpen(open: boolean): void;
}

export const uiStore = createStore<UiState>((set) => ({
  menuOpen: false,
  setMenuOpen: (menuOpen) => set({ menuOpen }),
}));

export function useUi<T>(selector: (s: UiState) => T): T {
  return useStore(uiStore, selector);
}
