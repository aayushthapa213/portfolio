/**
 * "Take the visitor to X" for the first-person world. The world is a lazy chunk, so a request made before it has
 * mounted (from the landing, say) waits here; a mounted world is told at once with the `aj:go-to` event.
 */
import { createStore } from 'zustand/vanilla';

export const GO_TO_EVENT = 'aj:go-to';

interface RoamState {
  mounted: boolean;
  pending: string | null;
  goTo(worldPlace: string): void;
  /** The world calls this when it mounts (and with false when it leaves). Returns any waiting destination, once. */
  setMounted(mounted: boolean): string | null;
}

export const roamStore = createStore<RoamState>((set, get) => ({
  mounted: false,
  pending: null,
  goTo: (worldPlace) => {
    if (get().mounted) window.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail: worldPlace }));
    else set({ pending: worldPlace });
  },
  setMounted: (mounted) => {
    const pending = mounted ? get().pending : null;
    set({ mounted, pending: null });
    return pending;
  },
}));
