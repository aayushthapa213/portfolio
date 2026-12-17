import type { AreaId } from '../world2/contracts.ts';

/** The village is the world. The first world stays reachable with ?world=1, for comparison only. */
export const isWorld2 = (search: string): boolean => new URLSearchParams(search).get('world') !== '1';

/**
 * The one table of semantic place ids: what the Worker's `go` events, the chat matcher, the landing and
 * #journey/<place> links say, and where that is. `area` is in the village; `v1` is the place in the first world.
 * Every `project:<slug>` id is answered by the `projects` row. Unit tests check it against GO_PLACES and PLACES.
 */
export const PLACE_TABLE: Readonly<Record<string, { area: AreaId; v1: string | null }>> = {
  intro: { area: 'gate', v1: 'intro' },
  story: { area: 'studio_lane', v1: 'story' },
  skills: { area: 'workshop_yard', v1: 'skills' },
  projects: { area: 'bazaar', v1: 'projects' },
  experiments: { area: 'workshop_yard', v1: null },
  horizon: { area: 'river_ghat', v1: 'horizon' },
  contact: { area: 'hill_view', v1: 'contact' },
  // The bamboo swing exists only in the village; the first world answers with its quiet horizon.
  ping: { area: 'ping_ground', v1: 'horizon' },
};

function row(place: string) {
  const key = place.startsWith('project:') ? 'projects' : place;
  return Object.hasOwn(PLACE_TABLE, key) ? PLACE_TABLE[key]! : null;
}

/** The village area for any public place id, or null for an unknown one. */
export const areaFor = (place: string): AreaId | null => row(place)?.area ?? null;

/** The first world's place for any public place id, or null. */
export const worldPlaceFor = (place: string): string | null => row(place)?.v1 ?? null;

/** World landmark -> the chat LANDMARKS id that describes it. */
export const WORLD_LANDMARK_TO_CHAT: Readonly<Record<string, string>> = {
  lm_cave_mouth: 'intro',
  lm_editing_studio: 'story',
  lm_workshop: 'skills',
  lm_museum: 'projects',
  lm_river_bend_pool: 'river-bend',
  lm_pavilion: 'contact',
};

/** World place -> the chat LANDMARKS id, for when the visitor is inside it or merely near it. */
export const WORLD_PLACE_TO_CHAT: Readonly<Record<string, string>> = {
  intro: 'intro',
  story: 'story',
  skills: 'skills',
  projects: 'projects',
  horizon: 'river-bend',
  contact: 'contact',
};
