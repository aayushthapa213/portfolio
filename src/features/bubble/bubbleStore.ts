/** The reply the robot is saying right now, if any. The talk bar writes it; the bubble reads it. */
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export interface Reply {
  id: number;
  /** As much of the answer as has arrived. Empty while the robot is thinking. */
  text: string;
  /** The whole answer has arrived. */
  done: boolean;
  /**
   * How the words are paced: `stream` as they arrive; `wait` holds them for a recorded line that is about to play;
   * a number is that recording's length in seconds.
   */
  pace: 'stream' | 'wait' | number;
  /** The voice has finished (or there is none), so the bubble may start its reading pause. */
  quiet: boolean;
}

interface BubbleState {
  reply: Reply | null;
  begin(): number;
  patch(id: number, patch: Partial<Reply>): void;
  clear(): void;
}

let next = 0;
export const bubbleStore = createStore<BubbleState>((set) => ({
  reply: null,
  begin: () => {
    const id = ++next;
    set({ reply: { id, text: '', done: false, pace: 'stream', quiet: false } });
    return id;
  },
  patch: (id, patch) => set((s) => (s.reply?.id === id ? { reply: { ...s.reply, ...patch } } : s)),
  clear: () => set({ reply: null }),
}));

export const useBubble = <T,>(sel: (s: BubbleState) => T): T => useStore(bubbleStore, sel);
