import { experienceStore } from '../../stores/experienceStore.ts';

/** Save-data users and slow links get the still. */
const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Whether the landing may draw the live Kiri. Everything else shows the still in the same layout. */
export function liveKiriAllowed(): boolean {
  const s = experienceStore.getState();
  return s.canRender3d && !s.reducedMotion && !saveData();
}

/** Wide enough for the pinned stage and the side rails. Below this the landing is a plain vertical flow. */
export const wide = () => matchMedia('(min-width: 768px)').matches;
