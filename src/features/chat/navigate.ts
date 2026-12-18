/** Carries out the chat's goTo(placeId): opens the world if needed and takes the visitor to the place in it. */
import { areaFor, isWorld2, worldPlaceFor } from '../../data/worldBridge.ts';
import { experienceStore } from '../../stores/experienceStore.ts';
import { roamStore } from '../../stores/roamStore.ts';
import type { GoPlace } from './intents.ts';

export function goToPlace(place: GoPlace): void {
  const s = experienceStore.getState();
  // The village reads the public id itself. Only the first world needs it translated: it has no ping, for one.
  const world = isWorld2(location.search) ? (areaFor(place) && place) : worldPlaceFor(place);
  if (world && (s.mode === '3d' || s.canRender3d)) roamStore.getState().goTo(world);
  // Opens the world from a page (or the text chapter where 3D is not available). Inside it, there is nothing to open.
  if (s.mode !== '3d') s.goToStop(place);
}
