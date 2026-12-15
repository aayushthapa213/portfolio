import { experienceStore } from '../../stores/experienceStore.ts';

/** Save-data users and slow links get the still. */
const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Whether the landing may draw the live robot. Everything else shows the still in the same layout. */
export function liveRobotAllowed(): boolean {
  const s = experienceStore.getState();
  return s.canRender3d && !s.reducedMotion && !saveData();
}
