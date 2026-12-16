import type { Vec3 } from './cameraStops.ts';

/** Semantic destinations shared with chat's goTo(placeId) action. Positions use the valley bake's metre scale. */
export const WORLD_PLACES = [
  { id: 'intro', label: 'Cave Mouth', position: [0, 1.6, 14] as Vec3, scene: 'hub' },
  { id: 'story', label: 'Editing Studio', position: [-7.5, 1.6, 3] as Vec3, scene: 'studio' },
  { id: 'skills', label: 'Skills Workshop', position: [6, 1.6, -6] as Vec3, scene: 'workshop' },
  { id: 'projects', label: 'Projects Museum', position: [8, 1.6, 4] as Vec3, scene: 'gallery' },
  { id: 'horizon', label: 'River Bend', position: [5, 1.6, -14] as Vec3, scene: 'hub' },
  { id: 'contact', label: 'Meeting Pavilion', position: [9, 1.6, -15] as Vec3, scene: 'finale' },
] as const;

export type WorldPlaceId = (typeof WORLD_PLACES)[number]['id'];
export interface WorldLandmark { id: string; position: Vec3; description: string; placeId: WorldPlaceId }

/** Approved descriptions only; exposed for Track B's describeLandmark tool. */
export const WORLD_LANDMARKS: readonly WorldLandmark[] = [
  { id: 'lm_cave_mouth', position: [0, 2, 13] as Vec3, description: 'The valley entrance beside the spring.', placeId: 'intro' },
  { id: 'lm_editing_studio', position: [-7.5, 1.6, 3] as Vec3, description: 'The Editing Studio tells how Aayush moved from video editing toward software.', placeId: 'story' },
  { id: 'lm_workshop', position: [6, 1.6, -6] as Vec3, description: 'The Skills Workshop shows the tools Aayush uses to build web apps and intelligent systems.', placeId: 'skills' },
  { id: 'lm_museum', position: [8, 1.6, 4] as Vec3, description: 'The Projects Museum features The Lamjung Drop and ShopIt Nepal, with live links.', placeId: 'projects' },
  { id: 'lm_river_bend_pool', position: [5, 1.6, -14] as Vec3, description: 'A quiet bend in the small river.', placeId: 'horizon' },
  { id: 'lm_pavilion', position: [9, 1.6, -15] as Vec3, description: 'The Meeting Pavilion is the place to reach Aayush.', placeId: 'contact' },
];

let lookTarget: string | null = null;
export function getLookedAtLandmark(): WorldLandmark | null {
  return WORLD_LANDMARKS.find((landmark) => landmark.id === lookTarget) ?? null;
}
export function setLookedAtLandmark(id: string | null): void { lookTarget = id; }
