/** The caption on screen in world2: a villager's line, or the robot's voice-over as a film subtitle. One at a time. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface Caption {
  id: number;
  /** Shown before the line. Empty for the narrator's voice-over, which needs no name. */
  speaker: string;
  text: string;
}

interface CaptionState {
  caption: Caption | null;
  show(speaker: string, text: string): number;
  /** Clears the caption; with an id, only if that caption is still the one on screen. */
  clear(id?: number): void;
}

let next = 0;
export const captionStore = createStore<CaptionState>((set) => ({
  caption: null,
  show: (speaker, text) => {
    const id = ++next;
    set({ caption: { id, speaker, text } });
    return id;
  },
  clear: (id) => set((s) => (id === undefined || s.caption?.id === id ? { caption: null } : s)),
}));

export const useCaption = <T,>(sel: (s: CaptionState) => T): T => useStore(captionStore, sel);
