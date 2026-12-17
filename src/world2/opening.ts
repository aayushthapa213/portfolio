/**
 * How the village opens. The landing's hero picture is a frame of this world (public/images/hero-village*.webp):
 * on a wide screen it is the layout's spawn view exactly, on a portrait screen it is `PORTRAIT_HERO`. Moving either
 * camera means capturing the picture again, or Explore's cross-fade no longer lines up.
 */
import type { Vec3 } from './contracts.ts';
import type { Shot } from './runtime.ts';

export const isPortrait = () => window.innerWidth < window.innerHeight;

/**
 * Where a visitor on a portrait screen starts: close enough to the gate that its beam is a lintel along the top edge,
 * with the path, the tree and the range below it. Still inside chapter 1's trigger.
 */
export const PORTRAIT_SPAWN = { z: 43.1, pitch: -0.17 };

/** The portrait hero picture's camera: back far enough for the whole gate under Machapuchare. */
export const PORTRAIT_HERO: Omit<Shot, 'seconds'> = {
  position: [2, 2.667, 58],
  lookAt: [2, 2.065, 52],
};

/** Seconds from the hero picture's camera to the visitor's eye, when no chapter takes the camera first. */
export const STEP_IN_SECONDS = 2.6;

/**
 * Chapter 1's cameras on a portrait screen, by anchor id. The authored ones stand in front of the gate, where a tall
 * lens fills its top quarter with the beam; these stand just past it.
 */
export const PORTRAIT_CAMS: Record<string, Omit<Shot, 'seconds'>> = {
  cam_c1_a: { position: [0.6, 2.2, 37.6], lookAt: [4.5, 2.2, -4] as Vec3 },
  cam_c1_b: { position: [2.6, 2.4, 31], lookAt: [5.5, 2.6, -4] as Vec3 },
};
