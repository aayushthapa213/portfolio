import { experienceStore, gpuBridge } from '../../stores/experienceStore.ts';
import { openWorld } from '../../utils/nav.ts';

/**
 * Click handler for the ways into the 3D world. Where 3D is not allowed the link's own href is followed.
 * Phones also ask for browser fullscreen, which only works from a click; where unsupported it does nothing.
 */
export function enterWorld(e: React.MouseEvent): void {
  gpuBridge.settle?.();
  if (!experienceStore.getState().canRender3d || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  startWorld();
}

/** Fullscreen (touch only, and only valid soon after a click) and then the world itself. */
export function startWorld(): void {
  if (window.matchMedia?.('(pointer: coarse)').matches) document.documentElement.requestFullscreen?.()?.catch(() => {});
  openWorld();
}
