import { experienceStore } from '../stores/experienceStore.ts';

/** WebGL context lost: switch to 2D for the rest of the session. The route, and so the text, stays put. */
export function onContextLost(): void {
  experienceStore.getState().fail3d('context-lost');
}
