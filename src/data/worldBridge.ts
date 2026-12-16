/**
 * The one table between the chat's semantic ids and the first-person world's. Neither side's public ids change:
 * chat speaks GO_PLACES and LANDMARKS ids (src/features/chat/intents.ts), the world speaks WORLD_PLACES and
 * WORLD_LANDMARKS ids (src/experience/worldMap.ts). A unit test checks both columns against their owners.
 */
export const CHAT_PLACE_TO_WORLD: Readonly<Record<string, string>> = {
  intro: 'intro',
  story: 'story',
  skills: 'skills',
  projects: 'projects',
  'project:lamjung-drop': 'projects',
  'project:shopit-nepal': 'projects',
  horizon: 'horizon',
  contact: 'contact',
};

/** The world place for any public place id (a chat destination or a #journey/<place> link), or null. */
export const worldPlaceFor = (place: string): string | null =>
  place.startsWith('project:') ? 'projects' : (CHAT_PLACE_TO_WORLD[place] ?? null);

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
