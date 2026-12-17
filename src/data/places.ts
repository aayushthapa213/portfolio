/**
 * The ONE table between the public, semantic place ids and today's camera stops.
 * Deep links (#journey/<place>), the map and any later voice or chat command use these ids only. Raw stop ids
 * stay internal to src/experience. When the world is redesigned, this table is what gets rewritten.
 */
import type { StopId } from '../experience/cameraStops.ts';

export interface Place {
  /** Public id. `project:<slug>` places are generated from the exhibit list below. */
  id: string;
  label: string;
  /** Today's stop that realises this place. */
  stop: StopId;
}

/** Exhibit slug to the stop that shows it (the gallery bays in walking order). */
const PROJECT_STOPS: Record<string, StopId> = {
  buildmypc: 'gallery_1',
  'lamjung-drop': 'gallery_2',
  'shopit-nepal': 'gallery_3',
  'ird-coupon-checker': 'gallery_4',
  'face-attendance-prototype': 'gallery_5',
  'ml-data-experiments': 'gallery_6',
};

export const PLACES: readonly Place[] = [
  { id: 'intro', label: 'The entrance', stop: 'mouth' },
  { id: 'story', label: 'Where it started', stop: 'valley' },
  { id: 'skills', label: 'The workshop', stop: 'workshop_0' },
  { id: 'projects', label: 'The gallery of projects', stop: 'gallery_0' },
  ...Object.entries(PROJECT_STOPS).map(([slug, stop]) => ({ id: `project:${slug}`, label: `Project: ${slug}`, stop })),
  { id: 'experiments', label: 'The unmapped chamber', stop: 'chamber_0' },
  { id: 'horizon', label: 'The quiet horizon', stop: 'horizon_0' },
  { id: 'contact', label: 'The meeting place', stop: 'finale_0' },
  // Village only; the first world has no swing and shows its horizon.
  { id: 'ping', label: 'The ping', stop: 'horizon_0' },
];

export const PLACE_IDS: readonly string[] = PLACES.map((p) => p.id);

export const isPlaceId = (id: string): boolean => PLACE_IDS.includes(id);

/** The stop for a place id, or null for an unknown id. */
export function stopIdForPlace(id: string): StopId | null {
  return PLACES.find((p) => p.id === id)?.stop ?? null;
}

/** The place shown for a stop: the exact one if there is one, otherwise the nearest place earlier in the walk. */
export function placeForStop(stop: StopId, order: readonly StopId[]): string {
  const exact = PLACES.find((p) => p.stop === stop);
  if (exact) return exact.id;
  const at = order.indexOf(stop);
  for (let i = at - 1; i >= 0; i--) {
    const earlier = PLACES.find((p) => p.stop === order[i]);
    if (earlier) return earlier.id;
  }
  return PLACES[0]!.id;
}
